FQBN ?= ATTinyCore:avr:attinyx5:chip=85,clock=8internal
BUILD_DIR ?= build
SKETCH := Arduino.ino
HEX := $(BUILD_DIR)/$(SKETCH).hex
FUSES_CONF := $(BUILD_DIR)/fuses.conf
MINIPRO_INFOIC_OVERRIDE := $(BUILD_DIR)/infoic-minipro-avr-fuses.xml
MINIPRO_READBACK := $(BUILD_DIR)/fuses-readback.txt

LFUSE ?= 0xe2
HFUSE ?= 0xdf
EFUSE ?= 0xff
LOCK  ?= 0xff

MINIPRO_PART ?= ATTINY85@DIP8
# Override this if minipro's infoic.xml is installed somewhere nonstandard.
MINIPRO_INFOIC ?= $(firstword $(wildcard /usr/local/share/minipro/infoic.xml /usr/share/minipro/infoic.xml))
AVRDUDE_PROG ?= usbasp
AVRDUDE_PORT ?=

AVRDUDE_FLAGS := -p t85 -c $(AVRDUDE_PROG) $(if $(AVRDUDE_PORT),-P $(AVRDUDE_PORT))

.PHONY: all hex fuses-conf minipro-infoic flash-minipro flash-avrdude fuses-avrdude clean help

all: $(HEX)

hex: $(HEX)

$(HEX): $(SKETCH)
	@mkdir -p $(BUILD_DIR)
	arduino-cli compile --warnings all --fqbn $(FQBN) --output-dir $(BUILD_DIR) .

fuses-conf:
	@mkdir -p $(BUILD_DIR)
	@printf "lfuse=%s\nhfuse=%s\nefuse=%s\nlock=%s\n" \
		"$(LFUSE)" "$(HFUSE)" "$(EFUSE)" "$(LOCK)" > $(FUSES_CONF)

# Build a private database copy. Only the ATtiny85 AVR fuse-width flag is
# changed; the installed minipro database remains untouched.
minipro-infoic: $(MINIPRO_INFOIC_OVERRIDE)

$(MINIPRO_INFOIC_OVERRIDE): tools/minipro-avr-infoic.py $(MINIPRO_INFOIC)
	@test -n "$(MINIPRO_INFOIC)" || { \
		echo "Error: cannot find minipro infoic.xml; set MINIPRO_INFOIC=/path/to/infoic.xml" >&2; \
		exit 1; \
	}
	@mkdir -p $(BUILD_DIR)
	@python3 tools/minipro-avr-infoic.py "$(MINIPRO_INFOIC)" "$@" > $(BUILD_DIR)/minipro-infoic.log 2>&1 || { \
		echo "ERROR: could not generate corrected minipro database" >&2; \
		cat $(BUILD_DIR)/minipro-infoic.log >&2; \
		exit 1; \
	}

flash-minipro: $(HEX) fuses-conf minipro-infoic
	@printf "Firmware programming: "
	@if minipro -p "$(MINIPRO_PART)" -s -w $(HEX) > $(BUILD_DIR)/minipro-firmware.log 2>&1; then \
		echo "OK"; \
	else \
		echo "ERROR"; \
		cat $(BUILD_DIR)/minipro-firmware.log >&2; \
		exit 1; \
	fi
	@printf "Fuse write command: "
	@if minipro --infoic "$(MINIPRO_INFOIC_OVERRIDE)" -p "$(MINIPRO_PART)" -w $(FUSES_CONF) -c config > $(BUILD_DIR)/minipro-fuses-write.log 2>&1; then \
		if grep -Eqi 'Fuses verify error|Writing fuses.*error' $(BUILD_DIR)/minipro-fuses-write.log; then \
			echo "ERROR"; \
			cat $(BUILD_DIR)/minipro-fuses-write.log >&2; \
			exit 1; \
		fi; \
		echo "OK"; \
	else \
		echo "ERROR"; \
		cat $(BUILD_DIR)/minipro-fuses-write.log >&2; \
		exit 1; \
	fi
	@if minipro --infoic "$(MINIPRO_INFOIC_OVERRIDE)" -p "$(MINIPRO_PART)" -r - -c config > $(MINIPRO_READBACK) 2>&1; then \
		:; \
	else \
		echo "Fuse readback: ERROR" >&2; \
		cat $(MINIPRO_READBACK) >&2; \
		exit 1; \
	fi
	@printf "Fuse readback verification: "
	@if python3 tools/verify-minipro-fuses.py $(FUSES_CONF) $(MINIPRO_READBACK) > $(BUILD_DIR)/minipro-fuses-verify.log 2>&1; then \
		echo "OK"; \
	else \
		echo "ERROR"; \
		cat $(BUILD_DIR)/minipro-fuses-verify.log >&2; \
		cat $(MINIPRO_READBACK) >&2; \
		exit 1; \
	fi

flash-avrdude: $(HEX)
	avrdude $(AVRDUDE_FLAGS) -U flash:w:$(HEX):i

fuses-avrdude:
	avrdude $(AVRDUDE_FLAGS) -U lfuse:w:$(LFUSE):m -U hfuse:w:$(HFUSE):m -U efuse:w:$(EFUSE):m

clean:
	rm -rf $(BUILD_DIR) $(SKETCH).lst

help:
	@echo "Targets:"
	@echo "  all / hex       Build $(HEX) (default)"
	@echo "  fuses-conf      Generate $(FUSES_CONF) for minipro CLI"
	@echo "  minipro-infoic  Generate corrected private minipro database for AVR fuses"
	@echo "  flash-minipro   Flash firmware, write fuses, and verify fuse readback"
	@echo "  flash-avrdude   Flash firmware with avrdude"
	@echo "  fuses-avrdude   Write fuses with avrdude"
	@echo "  clean           Remove $(BUILD_DIR)/ and $(SKETCH).lst"
	@echo ""
	@echo "Overrides: FQBN, BUILD_DIR, LFUSE ($(LFUSE)), HFUSE ($(HFUSE)), EFUSE ($(EFUSE)),"
	@echo "           MINIPRO_PART ($(MINIPRO_PART)), MINIPRO_INFOIC ($(if $(MINIPRO_INFOIC),$(MINIPRO_INFOIC),not found)),"
	@echo "           AVRDUDE_PROG ($(AVRDUDE_PROG)), AVRDUDE_PORT"
