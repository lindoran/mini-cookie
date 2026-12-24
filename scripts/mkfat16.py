#!/usr/bin/env python3
"""Create a FAT16 image for the mini-cookie SD card and ROM file layer.

The image is either a superfloppy FAT16 volume or has one FAT16 partition
starting at LBA 2048. The mini-cookie ROM supports the root directory only;
subdirectories are not created by this tool.
"""

import argparse
import datetime
import os
import struct
import sys

SECTOR_SIZE = 512
INVALID_DOS_CHARS = set('"*/:<>?\\|[]')


def parse_size_mib(value):
    text = str(value).strip().lower()
    if text.endswith("g"):
        mib = float(text[:-1]) * 1024
    elif text.endswith("m"):
        mib = float(text[:-1])
    else:
        mib = float(text)
    if not mib.is_integer() or mib <= 0:
        raise argparse.ArgumentTypeError("size must be a positive whole MiB")
    mib = int(mib)
    if mib > 2048:
        raise argparse.ArgumentTypeError("size must not exceed 2048 MiB")
    return mib


def parse_spc(value):
    spc = int(value)
    if spc not in (1, 2, 4, 8, 16, 32, 64, 128):
        raise argparse.ArgumentTypeError("sectors per cluster must be a power of two from 1 to 128")
    return spc


def clean_dos_part(text, width):
    chars = []
    for char in text.upper():
        if ord(char) < 32 or char in INVALID_DOS_CHARS:
            chars.append("_")
        elif char == "." or char == " ":
            chars.append("_")
        else:
            chars.append(char)
    return "".join(chars).strip("_")[:width] or "FILE"


def split_name(name):
    name = name.replace("\\", "/").rsplit("/", 1)[-1]
    if "." in name:
        base, ext = name.rsplit(".", 1)
    else:
        base, ext = name, ""
    base = clean_dos_part(base, 8)
    ext = clean_dos_part(ext, 3) if ext else ""
    return base, ext


def exact_dos_name(name):
    name = name.strip().upper()
    if "/" in name or "\\" in name:
        raise ValueError("target name must not contain a path")
    if "." in name:
        base, ext = name.rsplit(".", 1)
    else:
        base, ext = name, ""
    if not base or len(base) > 8 or len(ext) > 3:
        raise ValueError("target name must be an 8.3 name")
    if any(ord(ch) < 32 or ch in INVALID_DOS_CHARS or ch in " ." for ch in base + ext):
        raise ValueError("target name contains an invalid DOS character")
    return base.ljust(8) + ext.ljust(3)


def short_name(name, used):
    base, ext = split_name(name)
    candidate = base + ("." + ext if ext and ext != "FILE" else "")
    name11 = exact_dos_name(candidate)
    if name11 not in used:
        used.add(name11)
        return name11
    for number in range(1, 1000):
        suffix = "~" + str(number)
        stem = base[:8 - len(suffix)] + suffix
        candidate = stem + ("." + ext if ext and ext != "FILE" else "")
        name11 = exact_dos_name(candidate)
        if name11 not in used:
            used.add(name11)
            return name11
    raise ValueError("could not create a unique 8.3 name for " + name)


def dos_date_time(now):
    year = max(1980, now.year)
    dos_date = ((year - 1980) << 9) | (now.month << 5) | now.day
    dos_time = (now.hour << 11) | (now.minute << 5) | (now.second // 2)
    return dos_date, dos_time


def make_mbr(volume_sectors):
    mbr = bytearray(SECTOR_SIZE)
    partition_type = 0x06 if volume_sectors < 65536 else 0x0E
    entry = 446
    mbr[entry] = 0
    mbr[entry + 1:entry + 4] = b"\x00\x02\x00"
    mbr[entry + 4] = partition_type
    mbr[entry + 5:entry + 8] = b"\xff\xff\xff"
    struct.pack_into("<I", mbr, entry + 8, 2048)
    struct.pack_into("<I", mbr, entry + 12, volume_sectors)
    mbr[510:512] = b"\x55\xaa"
    return mbr


def make_volume(total_sectors, sectors_per_cluster, root_entries, label, partitioned):
    if root_entries < 16 or root_entries > 4096 or root_entries % 16:
        raise ValueError("root entries must be between 16 and 4096 and divisible by 16")
    root_sectors = (root_entries * 32 + SECTOR_SIZE - 1) // SECTOR_SIZE
    fat_sectors = 1
    while True:
        data_sectors = total_sectors - 1 - root_sectors - 2 * fat_sectors
        cluster_count = data_sectors // sectors_per_cluster
        needed = ((cluster_count + 2) * 2 + SECTOR_SIZE - 1) // SECTOR_SIZE
        if needed <= fat_sectors:
            break
        fat_sectors = needed
    if cluster_count < 4085:
        raise ValueError("volume is too small for FAT16; use at least 4 MiB")
    if cluster_count > 65524:
        raise ValueError("volume is too large for FAT16; use fewer MiB or a larger sectors-per-cluster value")

    boot = bytearray(SECTOR_SIZE)
    boot[0:3] = b"\xeb\x3c\x90"
    boot[3:11] = b"MSDOS5.0"
    struct.pack_into("<H", boot, 11, SECTOR_SIZE)
    boot[13] = sectors_per_cluster
    struct.pack_into("<H", boot, 14, 1)
    boot[16] = 2
    struct.pack_into("<H", boot, 17, root_entries)
    struct.pack_into("<H", boot, 19, total_sectors if total_sectors < 65536 else 0)
    boot[21] = 0xF8
    struct.pack_into("<H", boot, 22, fat_sectors)
    struct.pack_into("<H", boot, 24, 32)
    struct.pack_into("<H", boot, 26, 64)
    struct.pack_into("<I", boot, 28, 2048 if partitioned else 0)
    struct.pack_into("<I", boot, 32, total_sectors)
    boot[36] = 0x80
    boot[38] = 0x29
    serial = int(datetime.datetime.now().timestamp()) & 0xFFFFFFFF
    struct.pack_into("<I", boot, 39, serial)
    boot[43:54] = label.encode("ascii", "replace")[:11].ljust(11)
    boot[54:62] = b"FAT16   "
    boot[510:512] = b"\x55\xaa"

    fat = bytearray(fat_sectors * SECTOR_SIZE)
    struct.pack_into("<H", fat, 0, 0xFFF8)
    struct.pack_into("<H", fat, 2, 0xFFFF)
    data_sector = 1 + 2 * fat_sectors + root_sectors

    return boot, fat, fat_sectors, root_sectors, data_sector, cluster_count


def directory_entry(name11, data_size, cluster, attr, now):
    dos_date, dos_time = dos_date_time(now)
    entry = bytearray(32)
    entry[0:11] = name11.encode("ascii")
    entry[11] = attr
    entry[12:14] = b"\x00\x00"
    struct.pack_into("<H", entry, 14, dos_time)
    struct.pack_into("<H", entry, 16, dos_date)
    struct.pack_into("<H", entry, 18, dos_date)
    struct.pack_into("<H", entry, 22, dos_time)
    struct.pack_into("<H", entry, 24, dos_date)
    struct.pack_into("<H", entry, 26, cluster)
    struct.pack_into("<I", entry, 28, data_size)
    return entry


def collect_files(sources, file_specs):
    files = []
    for source in sources:
        if os.path.isfile(source):
            files.append((source, os.path.basename(source)))
        elif os.path.isdir(source):
            for name in sorted(os.listdir(source)):
                path = os.path.join(source, name)
                if os.path.isfile(path):
                    files.append((path, name))
        else:
            raise ValueError("source not found: " + source)
    for spec in file_specs:
        if "=" in spec:
            source, name = spec.split("=", 1)
        else:
            source, name = spec, os.path.basename(spec)
        if not os.path.isfile(source):
            raise ValueError("file not found: " + source)
        files.append((source, name))
    return files


def build_image(output, size_mib, sectors_per_cluster, root_entries, label, partitioned, sources, file_specs):
    total_sectors = size_mib * 2048
    partition_start = 2048 if partitioned else 0
    image = bytearray((partition_start + total_sectors) * SECTOR_SIZE)
    if partitioned:
        image[0:SECTOR_SIZE] = make_mbr(total_sectors)

    boot, fat_template, fat_sectors, root_sectors, data_sector, cluster_count = make_volume(
        total_sectors, sectors_per_cluster, root_entries, label, partitioned
    )
    volume_offset = partition_start * SECTOR_SIZE
    image[volume_offset:volume_offset + SECTOR_SIZE] = boot

    fat_bytes = fat_template
    image[volume_offset + SECTOR_SIZE:volume_offset + (1 + fat_sectors) * SECTOR_SIZE] = fat_bytes
    image[volume_offset + (1 + fat_sectors) * SECTOR_SIZE:
          volume_offset + (1 + 2 * fat_sectors) * SECTOR_SIZE] = fat_bytes

    root_offset = volume_offset + (1 + 2 * fat_sectors) * SECTOR_SIZE
    data_offset = volume_offset + data_sector * SECTOR_SIZE
    cluster_size = sectors_per_cluster * SECTOR_SIZE

    root = bytearray(root_entries * 32)
    now = datetime.datetime.now()
    root[0:32] = directory_entry(label.ljust(11), 0, 0, 0x08, now)

    used = set()
    current_cluster = 2
    entry_index = 1
    for host_path, target_name in collect_files(sources, file_specs):
        data = open(host_path, "rb").read()
        if "=" in target_name:
            raise ValueError("target name must not contain '='")
        try:
            name11 = exact_dos_name(target_name)
            if name11 in used:
                raise ValueError("duplicate exact name")
            used.add(name11)
        except ValueError:
            name11 = short_name(target_name, used)
        if entry_index >= root_entries:
            raise ValueError("root directory is full")

        cluster = 0
        if data:
            needed_clusters = (len(data) + cluster_size - 1) // cluster_size
            if current_cluster + needed_clusters - 1 > cluster_count + 1:
                raise ValueError("image is full while adding " + host_path)
            cluster = current_cluster
            end_cluster = current_cluster + needed_clusters
            for ch in range(current_cluster, end_cluster):
                next_cluster = ch + 1 if ch + 1 < end_cluster else 0xFFFF
                struct.pack_into("<H", fat_bytes, ch * 2, next_cluster)
            start = data_offset + (cluster - 2) * cluster_size
            image[start:start + len(data)] = data
            current_cluster = end_cluster

        root[entry_index * 32:(entry_index + 1) * 32] = directory_entry(name11, len(data), cluster, 0x20, now)
        entry_index += 1

    image[root_offset:root_offset + root_sectors * SECTOR_SIZE] = root[:root_sectors * SECTOR_SIZE]
    image[volume_offset + SECTOR_SIZE:volume_offset + (1 + fat_sectors) * SECTOR_SIZE] = fat_bytes
    image[volume_offset + (1 + fat_sectors) * SECTOR_SIZE:
          volume_offset + (1 + 2 * fat_sectors) * SECTOR_SIZE] = fat_bytes

    with open(output, "wb") as file:
        file.write(image)
    return len(collect_files(sources, file_specs)), image


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("-o", "--output", required=True, help="output .img file")
    parser.add_argument("--size-mib", type=parse_size_mib, default=16, help="volume size in MiB (default: 16)")
    parser.add_argument("--spc", type=parse_spc, help="sectors per cluster (default: selected for size)")
    parser.add_argument("--root-entries", type=int, default=512, help="root directory entries (default: 512)")
    parser.add_argument("--partition", action="store_true", help="place the FAT16 volume in an MBR partition at LBA 2048")
    parser.add_argument("--label", default="MINICOOKIE", help="11-character volume label")
    parser.add_argument("--file", action="append", default=[], metavar="SOURCE[=NAME.EXT]", help="copy a file; target may be an 8.3 name")
    parser.add_argument("sources", nargs="*", help="host files or directories to copy (top-level files only)")
    args = parser.parse_args()

    label = args.label.strip().upper().replace(" ", "_")
    if not label or len(label) > 11:
        parser.error("volume label must contain 1 to 11 characters")
    if any(ord(ch) < 32 or ch in INVALID_DOS_CHARS or ch == "." for ch in label):
        parser.error("volume label contains an invalid DOS character")

    spc = args.spc
    if spc is None:
        # 1 sector up to 16 MiB, then the smallest size that stays within FAT16's cluster limit
        spc = 1 if args.size_mib <= 16 else 2
        while args.size_mib * 2048 // spc > 65524:
            spc *= 2

    try:
        file_count, image = build_image(args.output, args.size_mib, spc, args.root_entries,
                                        label, args.partition, args.sources, args.file)
    except (OSError, ValueError) as error:
        parser.error(str(error))

    kind = "partitioned" if args.partition else "superfloppy"
    print("%s: %d file(s), %d MiB, FAT16, %d sector(s)/cluster, %s" %
          (args.output, file_count, args.size_mib, spc, kind))


if __name__ == "__main__":
    main()
