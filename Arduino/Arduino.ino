/*
 * mini-cookie clock and reset firmware
 * Target: ATtiny85 (ATTinyCore, 8 MHz internal oscillator)
 *
 * Physical Pinout (DIP-8 / SOIC-8):
 *   Pin 1 (PB5 / RESET) : External active-low reset input
 *   Pin 2 (PB3)         : Unused (input)
 *   Pin 3 (PB4 / OC1B)  : Clock output = f_clk / 2 (4 MHz, 50% duty)
 *   Pin 4 (GND)         : Ground
 *   Pin 5 (PB0)         : Unused (MOSI during ISP)
 *   Pin 6 (PB1 / OC1A)  : Unused (MISO during ISP; must remain input)
 *   Pin 7 (PB2)         : Target /RESET output (100 ms LOW at startup, then Hi-Z)
 *   Pin 8 (VCC)         : Supply voltage
 */

#include <avr/io.h>
#include <util/delay.h>

// Physical pin 7 = PB2 (Arduino D2)
// Physical pin 3 = PB4 / OC1B (Arduino D4)
static constexpr uint8_t RESET_BIT = PB2;
static constexpr uint8_t CLK_OUT_BIT = PB4;
static constexpr uint16_t RESET_PULSE_MS = 100;

#if F_CPU != 8000000UL
#warning "Expected F_CPU = 8000000UL (ATTinyCore: 8 MHz (internal)). _delay_ms(100) accuracy depends on F_CPU."
#endif

static void startClockDiv2(void) {
  // Ensure Timer/Counter1 uses the synchronous system clock (CLK_IO), not the PLL.
  PLLCSR &= ~(1 << PCKE);
  PRR &= ~(1 << PRTIM1);
  TIMSK &= ~((1 << OCIE1A) | (1 << OCIE1B) | (1 << TOIE1));

  // Clear Timer1 settings written by ATTinyCore's initToneTimerInternal() before reconfiguring.
  TCCR1 = 0;
  GTCCR = 0;
  TCNT1 = 0;

  // CTC mode with TOP = OCR1C = 0 -> Timer1 resets every 8 MHz clock cycle.
  // Toggle OC1B on compare match (OCR1B = 0) -> 8 MHz / 2 = 4 MHz, 50% duty cycle.
  OCR1C = 0;
  OCR1B = 0;
  OCR1A = 0;

  // ATtiny25/45/85 silicon errata: OC1B output requires COM1A[1:0] to match COM1B[1:0].
  // PB1 (OC1A, physical pin 6) remains an input (DDB1 = 0) so its output driver stays disabled.
  GTCCR = (1 << COM1B0);
  TCCR1 = (1 << CTC1) | (1 << COM1A0) | (1 << CS10);

  // Enable output driver on PB4 (OC1B, physical pin 3).
  DDRB |= (1 << CLK_OUT_BIT);
}

static void assertStartupResetPulse(void) {
  // Keep PORTB bit 2 cleared so pin 7 drives LOW when output, and has no internal
  // pull-up when released to High-Z (external 2.2k pull-up drives the line HIGH).
  PORTB &= ~(1 << RESET_BIT);
  DDRB |= (1 << RESET_BIT);

  _delay_ms(RESET_PULSE_MS);

  // Release pin 7 to High-Z (input, no pull-up).
  DDRB &= ~(1 << RESET_BIT);
}

void setup() {
  // Start the /2 clock first so the target receives a stable 4 MHz clock
  // throughout the entire 100 ms reset pulse.
  startClockDiv2();
  assertStartupResetPulse();
}

void loop() {
  // Timer1 runs purely in hardware; pin 7 remains Hi-Z until the next reset/power-up.
}
