#include <Arduino.h>
#include <BluetoothSerial.h>

// NodeMCU-32S ESP-32S kit + Ebyte E220-900T22D, original six-register map.
// The same sketch is flashed to both relays. No RF data is sent until the
// module's UART register layout has been recognized and channel 72 verified.
namespace {
constexpr int PIN_RADIO_RX = 26;  // ESP32 RX <- E220 TXD
constexpr int PIN_RADIO_TX = 25;  // ESP32 TX -> E220 RXD
constexpr int PIN_RADIO_AUX = 27;
constexpr int PIN_RADIO_M0 = 32;
constexpr int PIN_RADIO_M1 = 33;
constexpr int PIN_TX_LED = 2;   // NodeMCU-32S on-board blue LED: transmit / ready.
constexpr int PIN_RX_LED = 19;  // External LED via 330 ohm to GND: receive.
constexpr int PIN_TEST_BUTTON = 18;  // Normally open button to GND.
constexpr uint8_t TAIWAN_CHANNEL = 72;  // 850.125 + 72 = 922.125 MHz
constexpr size_t MAX_LINE = 120;

HardwareSerial radio(2);
BluetoothSerial bluetooth;
char bluetoothLine[MAX_LINE + 1];
char radioLine[MAX_LINE + 1];
size_t bluetoothLength = 0;
size_t radioLength = 0;
bool radioReady = false;
bool previousBluetoothClient = false;
uint32_t testSequence = 0;
uint32_t dummyGpsSequence = 0;

void flashLed(int pin, uint8_t count) {
  for (uint8_t i = 0; i < count; ++i) {
    digitalWrite(pin, HIGH);
    delay(140);
    digitalWrite(pin, LOW);
    if (i + 1 < count) delay(100);
  }
}

bool waitForAux(uint32_t timeoutMs) {
  const uint32_t started = millis();
  while (digitalRead(PIN_RADIO_AUX) == LOW) {
    if (millis() - started >= timeoutMs) return false;
    delay(2);
  }
  delay(5);
  return true;
}

bool command(const uint8_t *request, size_t requestLength, uint8_t *reply,
             size_t replyLength) {
  if (!waitForAux(2000)) return false;
  delay(100);  // Leave a clear idle interval between configuration frames.
  while (radio.available()) radio.read();
  radio.write(request, requestLength);
  radio.flush();
  const uint32_t started = millis();
  size_t received = 0;
  while (received < replyLength && millis() - started < 800) {
    if (radio.available()) reply[received++] = static_cast<uint8_t>(radio.read());
    else delay(1);
  }
  if (received != replyLength) {
    Serial.printf("E220 UART reply: %u/%u bytes", static_cast<unsigned>(received),
                  static_cast<unsigned>(replyLength));
    for (size_t i = 0; i < received; ++i) Serial.printf(" %02X", reply[i]);
    Serial.println();
  }
  return received == replyLength;
}

bool readRegisters(uint8_t regs[6]) {
  const uint8_t request[] = {0xC1, 0x00, 0x06};
  uint8_t reply[9];
  if (!command(request, sizeof(request), reply, sizeof(reply))) return false;
  if (reply[0] != 0xC1 || reply[1] != 0x00 || reply[2] != 0x06) {
    Serial.printf("E220 unexpected read header: %02X %02X %02X\n", reply[0], reply[1], reply[2]);
    return false;
  }
  memcpy(regs, reply + 3, 6);
  return true;
}

bool writeRegisters(const uint8_t current[6], const uint8_t desired[6]) {
  // Use the manual's single-register command and write only changed bytes.
  for (uint8_t address = 0; address < 6; ++address) {
    if (current[address] == desired[address]) continue;
    const uint8_t request[] = {0xC0, address, 0x01, desired[address]};
    uint8_t reply[4];
    Serial.printf("E220 setting register %02X to %02X\n", address, desired[address]);
    if (!command(request, sizeof(request), reply, sizeof(reply))) return false;
    if (reply[0] != 0xC1 || reply[1] != address || reply[2] != 0x01 ||
        reply[3] != desired[address]) return false;
  }
  return true;
}

bool configureRadio() {
  digitalWrite(PIN_RADIO_M0, HIGH);
  digitalWrite(PIN_RADIO_M1, HIGH);  // Mode 3: configuration, RF disabled.
  Serial.printf("E220 AUX before configuration: %s\n", digitalRead(PIN_RADIO_AUX) ? "HIGH" : "LOW");
  if (!waitForAux(2000)) {
    Serial.println("E220 check failed: AUX stayed LOW");
    return false;
  }
  radio.begin(9600, SERIAL_8N1, PIN_RADIO_RX, PIN_RADIO_TX);

  uint8_t regs[6];
  if (!readRegisters(regs)) {
    Serial.println("E220 check failed: no valid register read");
    return false;
  }
  Serial.printf("E220 registers: %02X %02X %02X %02X %02X %02X\n",
                regs[0], regs[1], regs[2], regs[3], regs[4], regs[5]);

  // In this E220 command map address 02 is REG0. Requiring the documented
  // 9600/8N1/2.4-kbps value prevents writing the wrong map on a newer variant.
  if (regs[2] != 0x62) {
    Serial.println("E220 check failed: REG0 is not the expected 9600/8N1/2.4-kbps value");
    return false;
  }

  uint8_t desired[6];
  memcpy(desired, regs, sizeof(desired));
  desired[0] = 0x00;  // Shared transparent-mode address.
  desired[1] = 0x00;
  desired[3] = static_cast<uint8_t>((desired[3] & 0xFC) | 0x03); // 10 dBm.
  desired[4] = TAIWAN_CHANNEL;
  desired[5] = 0x10;  // Transparent, RSSI byte off, LBT on.
  if (memcmp(regs, desired, sizeof(desired)) != 0) {
    if (!writeRegisters(regs, desired)) {
      Serial.println("E220 check failed: register write was not acknowledged");
      return false;
    }
    if (!waitForAux(2000)) {
      Serial.println("E220 check failed: AUX stayed LOW after register write");
      return false;
    }
    delay(100);  // Allow the module to settle after a persistent register write.
    uint8_t verified[6];
    bool matched = false;
    for (int attempt = 0; attempt < 3 && !matched; ++attempt) {
      matched = readRegisters(verified) && memcmp(verified, desired, sizeof(desired)) == 0;
      if (!matched) delay(100);
    }
    if (!matched) {
      Serial.println("E220 check failed: register readback differs");
      return false;
    }
  } else {
    Serial.println("E220 settings already verified; no flash write needed");
  }
  digitalWrite(PIN_RADIO_M0, LOW);
  digitalWrite(PIN_RADIO_M1, LOW);  // Mode 0: transparent transmission.
  if (!waitForAux(2000)) {
    Serial.println("E220 check failed: AUX stayed LOW in transmit mode");
    return false;
  }
  return true;
}

uint16_t crc16(const char *data, size_t length) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < length; ++i) {
    crc ^= static_cast<uint16_t>(static_cast<uint8_t>(data[i])) << 8;
    for (int bit = 0; bit < 8; ++bit) {
      crc = (crc & 0x8000) ? static_cast<uint16_t>((crc << 1) ^ 0x1021)
                           : static_cast<uint16_t>(crc << 1);
    }
  }
  return crc;
}

int hexDigit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

bool validLine(const char *line, size_t length) {
  if (length < 12 || length > MAX_LINE || strncmp(line, "P,1,", 4) != 0) return false;
  if (line[length - 1] != '\n' || line[length - 6] != '*') return false;
  uint16_t received = 0;
  for (size_t i = length - 5; i < length - 1; ++i) {
    const int digit = hexDigit(line[i]);
    if (digit < 0) return false;
    received = static_cast<uint16_t>((received << 4) | digit);
  }
  return received == crc16(line, length - 6);
}

bool validTestLine(const char *line, size_t length) {
  if (length < 12 || length > MAX_LINE || strncmp(line, "T,1,", 4) != 0) return false;
  if (line[length - 1] != '\n' || line[length - 6] != '*') return false;
  uint16_t received = 0;
  for (size_t i = length - 5; i < length - 1; ++i) {
    const int digit = hexDigit(line[i]);
    if (digit < 0) return false;
    received = static_cast<uint16_t>((received << 4) | digit);
  }
  return received == crc16(line, length - 6);
}

bool sendRadioLine(const char *line, size_t length) {
  if (!radioReady) return false;
  if (!waitForAux(2000)) {
    Serial.println("Not sent: E220 AUX stayed LOW (busy) for 2 s; check the AUX -> P27 wire");
    return false;
  }
  digitalWrite(PIN_TX_LED, HIGH);
  radio.write(reinterpret_cast<const uint8_t *>(line), length);
  radio.flush();
  const bool auxReady = waitForAux(2000);
  delay(140);  // Keep the pulse visible even for a short UART frame.
  digitalWrite(PIN_TX_LED, LOW);
  if (!auxReady) Serial.println("E220 AUX timeout after TX");
  return auxReady;
}

void sendTestPacket() {
  if (!radioReady) {
    Serial.println("E220 not ready; test packet not sent");
    return;
  }
  char line[48];
  const unsigned id = static_cast<unsigned>(ESP.getEfuseMac() & 0xFFFF);
  const int bodyLength = snprintf(line, sizeof(line), "T,1,%04X,%lu", id,
                                  static_cast<unsigned long>(++testSequence));
  if (bodyLength < 0 || bodyLength > static_cast<int>(sizeof(line)) - 7) return;
  const uint16_t crc = crc16(line, static_cast<size_t>(bodyLength));
  const int suffixLength = snprintf(line + bodyLength, sizeof(line) - bodyLength,
                                    "*%04X\n", crc);
  const size_t length = static_cast<size_t>(bodyLength + suffixLength);
  if (!sendRadioLine(line, length)) return;
  Serial.print("LoRa TEST TX: ");
  Serial.write(line, length);
}

void printGpsPosition(const char *line, const char *direction) {
  unsigned long senderId, sequence, accuracyCm;
  unsigned long long timestampMs;
  long latitudeE7, longitudeE7;
  int consumed = 0;
  const int fields = sscanf(line, "P,1,%8lx,%lu,%llu,%ld,%ld,%lu%n",
      &senderId, &sequence, &timestampMs, &latitudeE7, &longitudeE7,
      &accuracyCm, &consumed);
  if (fields != 6 || line[consumed] != '*' || latitudeE7 < -900000000L ||
      latitudeE7 > 900000000L || longitudeE7 < -1800000000L ||
      longitudeE7 > 1800000000L || accuracyCm > 10000000UL) return;
  const bool dummy = (senderId & 0xFFFF0000UL) == 0xD00D0000UL;
  Serial.printf("GPS %s%s: id=%08lX seq=%lu lat=%.7f lon=%.7f accuracy=%.2f m timestamp=%llu\n",
      direction, dummy ? " (DUMMY)" : "", senderId, sequence,
      latitudeE7 / 1e7, longitudeE7 / 1e7, accuracyCm / 100.0, timestampMs);
}

void sendDummyGpsPacket() {
  if (!radioReady) {
    Serial.println("E220 not ready; dummy GPS packet not sent");
    return;
  }
  // Synthetic coordinates and timestamp, never read from a phone or GPS sensor.
  // D00Dxxxx marks this test source in the readable serial output.
  const unsigned long senderId = 0xD00D0000UL |
      static_cast<unsigned long>(ESP.getEfuseMac() & 0xFFFF);
  const unsigned long sequence = ++dummyGpsSequence;
  const unsigned long long timestampMs = 1700000000000ULL + sequence * 5000ULL;
  char line[MAX_LINE + 1];
  const int bodyLength = snprintf(line, sizeof(line),
      "P,1,%08lX,%lu,%llu,250000000,1210000000,500", senderId, sequence, timestampMs);
  if (bodyLength < 0 || bodyLength > static_cast<int>(sizeof(line)) - 7) return;
  const uint16_t crc = crc16(line, static_cast<size_t>(bodyLength));
  const int suffixLength = snprintf(line + bodyLength, sizeof(line) - bodyLength,
      "*%04X\n", crc);
  if (suffixLength != 6) return;
  const size_t length = static_cast<size_t>(bodyLength + suffixLength);
  if (!validLine(line, length) || !sendRadioLine(line, length)) return;
  Serial.print("LoRa TX: ");
  Serial.write(line, length);
  printGpsPosition(line, "TX");
}

template <typename StreamT>
void acceptBytes(StreamT &source, char *line, size_t &length,
                 void (*onLine)(const char *, size_t)) {
  while (source.available()) {
    const char c = static_cast<char>(source.read());
    if (c == '\r') continue;
    if (c == '\n') {
      if (length < MAX_LINE) {
        line[length++] = '\n';
        line[length] = '\0';
        onLine(line, length);
      }
      length = 0;
    } else if (length < MAX_LINE - 1) {
      line[length++] = c;
    } else {
      length = 0;  // Drop an overlong frame.
    }
  }
}

void fromBluetooth(const char *line, size_t length) {
  if (!radioReady || !validLine(line, length)) return;
  if (!sendRadioLine(line, length)) return;
  Serial.print("LoRa TX: ");
  Serial.write(line, length);
}

void fromRadio(const char *line, size_t length) {
  if (validTestLine(line, length)) {
    Serial.print("LoRa TEST RX: ");
    Serial.write(line, length);
    flashLed(PIN_RX_LED, 1);
    return;
  }
  if (!validLine(line, length)) return;
  if (bluetooth.hasClient()) bluetooth.write(reinterpret_cast<const uint8_t *>(line), length);
  Serial.print("LoRa RX: ");
  Serial.write(line, length);
  printGpsPosition(line, "RX");
  flashLed(PIN_RX_LED, 1);
}
}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(PIN_TEST_BUTTON, INPUT_PULLUP);
  pinMode(PIN_TX_LED, OUTPUT);
  digitalWrite(PIN_TX_LED, LOW);
  pinMode(PIN_RX_LED, OUTPUT);
  digitalWrite(PIN_RX_LED, LOW);
  pinMode(PIN_RADIO_AUX, INPUT);
  pinMode(PIN_RADIO_M0, OUTPUT);
  pinMode(PIN_RADIO_M1, OUTPUT);
  digitalWrite(PIN_RADIO_M0, HIGH);
  digitalWrite(PIN_RADIO_M1, HIGH);

  radioReady = configureRadio();
  Serial.println(radioReady ? "E220 ready: 922.125 MHz, 10 dBm"
                            : "E220 CONFIG FAILED: RF left disabled; check module revision/wiring");
  if (radioReady) flashLed(PIN_TX_LED, 2);  // Two blue blinks: E220 ready.
  Serial.println("Send t over USB for one LoRa test packet");
  Serial.println("Send g over USB or press the GPIO18 button for one DUMMY GPS packet (25.0000000, 121.0000000)");

  const uint64_t mac = ESP.getEfuseMac();
  char name[24];
  snprintf(name, sizeof(name), "TALAN-%04X", static_cast<unsigned>(mac & 0xFFFF));
#ifdef TALAN_WOKWI
  // Wokwi does not emulate Bluetooth Classic; starting it trips the task watchdog.
  Serial.println("Bluetooth disabled in Wokwi simulation build");
#else
  bluetooth.begin(name);
  Serial.printf("Bluetooth name: %s\n", name);
#endif
}

void loop() {
  // One dummy GPS frame per press, with a 35 ms debounce interval.
  static int lastButtonReading = HIGH;
  static int stableButtonState = HIGH;
  static uint32_t buttonChangedAt = 0;
  const int buttonReading = digitalRead(PIN_TEST_BUTTON);
  const uint32_t now = millis();
  if (buttonReading != lastButtonReading) {
    buttonChangedAt = now;
    lastButtonReading = buttonReading;
  }
  if (buttonReading != stableButtonState && now - buttonChangedAt >= 35) {
    stableButtonState = buttonReading;
    if (stableButtonState == LOW) {
      Serial.println("Button pressed (GPIO18): sending dummy GPS");
      sendDummyGpsPacket();
    }
  }
  const bool hasClient = bluetooth.hasClient();
  if (hasClient && !previousBluetoothClient) {
    bluetooth.print(radioReady ? "S,RADIO,READY\n" : "S,RADIO,CONFIG_ERROR\n");
  }
  previousBluetoothClient = hasClient;
  while (Serial.available()) {
    const char command = static_cast<char>(Serial.read());
    if (command == 't' || command == 'T') sendTestPacket();
    if (command == 'g' || command == 'G') sendDummyGpsPacket();
  }
  acceptBytes(bluetooth, bluetoothLine, bluetoothLength, fromBluetooth);
  if (radioReady) acceptBytes(radio, radioLine, radioLength, fromRadio);
  delay(2);
}
