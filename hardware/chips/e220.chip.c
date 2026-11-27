// Minimal E220-900T22D UART model for wiring and configuration checks.
// It models the register exchange used by TalanRelay.ino. It does not model RF.
#include "wokwi-api.h"
#include <stdint.h>

typedef struct {
  pin_t m0;
  pin_t m1;
  pin_t aux;
  uart_dev_t uart;
  uint8_t regs[6];
  uint8_t request[9];
  uint8_t length;
  uint8_t expected;
  uint8_t reply[9];
} chip_state_t;

static chip_state_t chip_state;

static void reset_request(chip_state_t *chip) {
  chip->length = 0;
  chip->expected = 0;
}

static void reply_with_registers(chip_state_t *chip, uint8_t address, uint8_t count) {
  chip->reply[0] = 0xc1;
  chip->reply[1] = address;
  chip->reply[2] = count;
  for (int i = 0; i < count; i++) chip->reply[i + 3] = chip->regs[address + i];
  uart_write(chip->uart, chip->reply, count + 3);
}

static void on_uart_rx_data(void *user_data, uint8_t byte) {
  chip_state_t *chip = (chip_state_t *)user_data;

  // The E220 configuration command is accepted only in M1=M0=HIGH mode.
  if (pin_read(chip->m0) != HIGH || pin_read(chip->m1) != HIGH) {
    return;  // Transparent mode RF transmission is outside this model.
  }

  if (chip->length == 0) {
    if (byte != 0xc0 && byte != 0xc1 && byte != 0xc2) return;
    chip->expected = 3;
  }
  chip->request[chip->length++] = byte;
  if (chip->length == 3) {
    const uint8_t address = chip->request[1];
    const uint8_t count = chip->request[2];
    if (count == 0 || address + count > 6) {
      reset_request(chip);  // Outside the six-register map this model knows.
      return;
    }
    if (chip->request[0] != 0xc1) chip->expected = 3 + count;
  }
  if (chip->length < chip->expected) return;

  // C0/C2 write `count` registers from `address`; C1 reads them. All reply C1.
  const uint8_t address = chip->request[1];
  const uint8_t count = chip->request[2];
  if (chip->request[0] != 0xc1) {
    for (int i = 0; i < count; i++) chip->regs[address + i] = chip->request[i + 3];
  }
  reply_with_registers(chip, address, count);
  reset_request(chip);
}

void chip_init(void) {
  chip_state_t *chip = &chip_state;
  chip->m0 = pin_init("M0", INPUT);
  chip->m1 = pin_init("M1", INPUT);
  chip->aux = pin_init("AUX", OUTPUT_HIGH);
  pin_init("VCC", INPUT);
  pin_init("GND", INPUT);

  // The source firmware accepts this original E220 six-register map.
  chip->regs[2] = 0x62;  // 9600 baud, 8N1, 2.4 kbps air rate.
  const uart_config_t config = {
    .tx = pin_init("TXD", OUTPUT_HIGH),
    .rx = pin_init("RXD", INPUT),
    .baud_rate = 9600,
    .rx_data = on_uart_rx_data,
    .user_data = chip,
  };
  chip->uart = uart_init(&config);
  reset_request(chip);
}
