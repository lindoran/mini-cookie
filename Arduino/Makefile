FQBN ?= ATTinyCore:avr:attinyx5:chip=85,clock=737external
BUILD_DIR ?= build
SKETCH := Arduino.ino
HEX := $(BUILD_DIR)/$(SKETCH).hex
FUSES_CONF := $(BUILD_DIR)/fuses.conf

LFUSE ?= 0xe0
HFUSE ?= 0xdf
EFUSE ?= 0xff
LOCK  ?= 0xff

MINIPRO_PART ?= ATTINY85@DIP8
AVRDUDE_PROG ?= usbasp
AVRDUDE_PORT ?=

AVRDUDE_FLAGS := -p t85 -c $(AVRDUDE_PROG) $(if $(AVRDUDE_PORT),-P $(AVRDUDE_PORT))

.PHONY: all hex fuses-conf flash-minipro flash-avrdude fuses-avrdude clean help

all: $(HEX)

hex: $(HEX)

$(HEX): $(SKETCH)
	@mkdir -p $(BUILD_DIR)
	arduino-cli compile --warnings all --fqbn $(FQBN) --output-dir $(BUILD_DIR) .

fuses-conf:
	@mkdir -p $(BUILD_DIR)
	@printf "lfuse=%s\nhfuse=%s\nefuse=%s\nlock=%s\n" \
		"$(LFUSE)" "$(HFUSE)" "$(EFUSE)" "$(LOCK)" > $(FUSES_CONF)
	@echo "Wrote $(FUSES_CONF)"

flash-minipro: $(HEX) fuses-conf
	minipro -p "$(MINIPRO_PART)" -s -w $(HEX)
	minipro -p "$(MINIPRO_PART)" -w $(FUSES_CONF) -c config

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
	@echo "  flash-minipro   Flash firmware and fuses with minipro CLI"
	@echo "  flash-avrdude   Flash firmware with avrdude"
	@echo "  fuses-avrdude   Write fuses with avrdude"
	@echo "  clean           Remove $(BUILD_DIR)/ and $(SKETCH).lst"
	@echo ""
	@echo "Overrides: FQBN, BUILD_DIR, LFUSE ($(LFUSE)), HFUSE ($(HFUSE)), EFUSE ($(EFUSE)),"
	@echo "           MINIPRO_PART ($(MINIPRO_PART)), AVRDUDE_PROG ($(AVRDUDE_PROG)), AVRDUDE_PORT"
