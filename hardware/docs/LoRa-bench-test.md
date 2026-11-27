# LoRa bench test — 2026-11-17

Two physical NodeMCU-32S ESP32 + Ebyte E220 units passed a bidirectional packet test over the radio link. Both USB serial monitors ran at 115200 baud. These results are from hardware, not Wokwi.

| Unit | USB port | Firmware Bluetooth name | E220 register readback |
| --- | --- | --- | --- |
| Original transmitter | COM8 | TALAN-0968 | `00 00 62 03 48 10` |
| Added receiver | COM9 | TALAN-5020 | `00 00 62 03 48 10` |

Both printed `E220 ready: 922.125 MHz, 10 dBm`. These are the configured frequency and power; RF output power was not measured.

## Transmitter to receiver

After sending `t` to COM8:

```text
COM8: LoRa TEST TX: T,1,0968,1*0C6D
COM9: LoRa TEST RX: T,1,0968,1*0C6D
```

## Receiver to transmitter

After sending `t` to COM9:

```text
COM9: LoRa TEST TX: T,1,5020,1*8440
COM8: LoRa TEST RX: T,1,5020,1*8440
```

The receive log appears only after the frame checksum passes. This confirms packet reception in each direction under the bench conditions. Range, RSSI, packet loss rate, and physical LED illumination were not measured.

The firmware drives the GPIO2 LED for one pulse when sending and two pulses when receiving a valid frame. To repeat, open each board's Serial Monitor at 115200 baud, confirm `E220 ready`, then send `t` from either unit. Only one application can hold each COM port at a time.

The receiver needed manual download mode (hold BOOT/IO0, tap EN/RESET, release BOOT). Its USB connection interrupted earlier uploads; the final firmware upload completed and its flash hash verified. Configuration now uses individual writes for changed E220 registers, waits between commands, and checks the complete register readback before enabling RF.

## Dummy GPS test

The later dummy GPS build was uploaded to both physical boards and both flash hashes verified. Each USB `g` command sends one synthetic position in the app's `P,1,...*CRC` format and prints decoded fields. Test values: latitude 25.0000000, longitude 121.0000000, accuracy 5.00 m, and a synthetic timestamp. The sender ID prefix `D00D` identifies test data in the serial output.

Confirmed COM8 to COM9:

```text
COM8 TX: P,1,D00D0968,2,1700000010000,250000000,1210000000,500*B73D
COM9 RX: P,1,D00D0968,2,1700000010000,250000000,1210000000,500*B73D
GPS RX (DUMMY): id=D00D0968 seq=2 lat=25.0000000 lon=121.0000000 accuracy=5.00 m timestamp=1700000010000
```

Confirmed COM9 to COM8:

```text
COM9 TX: P,1,D00D5020,1,1700000005000,250000000,1210000000,500*9EA7
COM8 RX: P,1,D00D5020,1,1700000005000,250000000,1210000000,500*9EA7
GPS RX (DUMMY): id=D00D5020 seq=1 lat=25.0000000 lon=121.0000000 accuracy=5.00 m timestamp=1700000005000
```

The first forward dummy packet was not observed at COM9; the second succeeded. This short manual check confirms successful GPS-format transfers in both directions; it does not establish a packet loss rate or a real GPS fix. Both serial monitor sessions were closed after testing so the ports are available in Arduino IDE.

The firmware now uses the blue GPIO2 LED for transmit (two flashes on startup mean ready), and the external GPIO19 LED for one pulse per valid received frame. A GPIO18 button sends the short test frame; use USB `g` for the dummy GPS frame.
