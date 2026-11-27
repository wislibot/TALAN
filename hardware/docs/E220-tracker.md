# NodeMCU-32S and E220 two-phone tracker

Two Android phones exchange their own positions through matching NodeMCU-32S ESP-32S kit + E220-900T22D relays. Each phone shows the other phone on a map. No separate GPS module is needed.

```text
Android A (GPS + app) <BT SPP> ESP32 A <UART> E220 A ))) ((( E220 B <UART> ESP32 B <BT SPP> Android B (GPS + app)
```

## Hardware (repeat for both relays)

This pin plan is for a **38-pin NodeMCU-32S ESP-32S kit** and an **Ebyte E220-900T22D UART module**. Check those exact model markings on your physical boards before wiring: "NodeMCU" and "Ebyte E220" alone do not identify a unique pinout. The [Ai-Thinker NodeMCU-32S specification](https://mischianti.org/wp-content/uploads/2024/02/nodemcu-32s_product_specification.pdf) (manufacturer-authored PDF, mirrored by Mischianti) and the [Ebyte E220-900T22D manual](https://www.ebyte.com/Uploadfiles/Files/2021-7-6/202176188184448.pdf) define the pins below. The [board pinout image supplied for this project](../ESP32-NODEMCU-ESP-32S-Kit-pinout-high-res-mischianti.png) agrees with the Ai-Thinker table. Use the **GPIO labels**, not header position numbers.

The [zoomable wiring diagram](E220-ESP32S-wiring.svg) shows the connections used by the firmware. The device boxes are schematic symbols; follow the printed GPIO labels on the actual board. The E220 manual's optional pull-ups on TXD and AUX apply to some 5 V controllers, so they are not part of this 3.3 V wiring.

| E220-900T22D | NodeMCU-32S ESP-32S | Purpose |
| --- | --- | --- |
| Pin 1 M0 | P32 / GPIO32 | Mode control |
| Pin 2 M1 | P33 / GPIO33 | Mode control |
| Pin 3 RXD | P25 / GPIO25 | UART2 TX |
| Pin 4 TXD | P26 / GPIO26 | UART2 RX |
| Pin 5 AUX | P27 / GPIO27 | Ready/busy input |
| Pin 6 VCC | stable 3.3 V supply | Radio power |
| Pin 7 GND | GND | Shared ground |
| SMA | suitable 920–925 MHz antenna | RF |

Use a supply with enough margin for both the ESP32 and the E220's transmit bursts. The E220 product page lists roughly 110 mA during 22 dBm transmission. Confirm the NodeMCU board's 3.3 V regulator rating before taking radio power from its 3V3 header. Attach the antenna before any RF test. Do not connect 5 V UART signals to the ESP32.

## Radio setup for Taiwan

The [NCC low-power radio specification](https://istkdb.ncc.gov.tw/kdb/KDB_200/1) lists **920–925 MHz** for other IoT devices. The E220 factory channel can be outside this range. The firmware targets E220 channel **72 = 922.125 MHz** at **10 dBm** and enables listen-before-talk. Its boot sequence keeps M0/M1 in configuration mode, reads the original E220 six-register layout, writes settings only if they differ, verifies any write after AUX returns ready, and only then enables transparent RF mode. If the command map or wiring differs, RF stays disabled and the USB serial monitor prints `E220 CONFIG FAILED` with a more specific check result.

This is a prototype channel plan. Check the module and finished device approval status, antenna, and applicable NCC conditions before outdoor use or distribution.

## Firmware

In Arduino IDE, add Espressif's stable board-manager URL `https://espressif.github.io/arduino-esp32/package_esp32_index.json` in **File → Preferences → Additional Boards Manager URLs**. Install **esp32 by Espressif Systems** (3.x) from Boards Manager. Open [TalanRelay.ino](../firmware/TalanRelay/TalanRelay.ino), select **NodeMCU-32S** (`esp32:esp32:nodemcu-32s`) and its USB port, then upload the **same sketch** to both boards. Open Serial Monitor at **115200 baud** and verify `E220 ready`. Each board advertises a distinct `TALAN-XXXX` Bluetooth Classic SPP name. [Espressif Arduino installation guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html)

### ESP32-to-E220 test without phones

For an external LED and a physical test button, use the [illustrated wiring guide](LED-button-wiring.html) or [static schematic](LED-button-schematic.svg). The external LED is the **receive** indicator: connect GPIO19 through 330 ohms to the LED anode (long leg), and its cathode (short leg / flat rim side) to GND. Connect a normally open tactile button between GPIO18 and GND, using one leg from each electrically separate contact pair. The firmware enables `INPUT_PULLUP` and debounces the button for 35 ms; each new press sends one test packet. Holding the button does not repeat transmissions. This firmware, including button support and dummy GPS commands, is now flashed on both physical units; see the [hardware test results](LoRa-bench-test.md). The Wokwi circuit (`diagram.json`) includes the same receive LED, 330 ohm resistor and button, plus a blue LED on GPIO2 standing in for the on-board transmit LED; click the green TEST button in the simulator to send a packet. Wokwi runs a separate build in `build/wokwi` compiled with `-DTALAN_WOKWI`, which skips Bluetooth because the simulator cannot emulate Bluetooth Classic. Flash the boards from `build/`, never from `build/wokwi`.

The Ai-Thinker NodeMCU-32S schematic connects its blue LED to **GPIO2** (active high); it is the **transmit** indicator and pulses once per sent packet. On boot, **two flashes** mean the ESP32 verified the E220 settings and saw AUX ready. `E220 CONFIG FAILED` means this local connection check failed. Some NodeMCU-compatible boards omit the blue LED; in that case add a second external LED from GPIO2 through a 330 ohm resistor to GND.

With Serial Monitor at **115200 baud**, enter `t` and press Send. The ESP32 sends one checksum-protected `T,1,...` diagnostic frame at 922.125 MHz. **One blue LED pulse** and `LoRa TEST TX:` mean the ESP32 sent the frame to the E220 UART and AUX returned ready; they do not prove that another radio received it. To prove the RF link, flash this sketch onto a second ESP32/E220 unit, power both with antennas attached, and send `t` on one unit. The other must print `LoRa TEST RX:` and pulse the external GPIO19 receive LED once. Normal app position frames use the same transmit and receive LEDs. No automatic test frames are sent.

### Send dummy GPS data

With this firmware on both physical units, open their USB Serial Monitors at **115200 baud**. Enter `g` on either unit to send one synthetic position using the app's `P,1,...*CRC` frame format. The fixed coordinates are **25.0000000, 121.0000000**, accuracy **5.00 m**, and a deliberately synthetic timestamp. The sender ID begins with `D00D` to label test data. No phone or GPS module is used. Each `g` increments the packet sequence; sending is manual, not periodic.

The sender prints `LoRa TX: P,1,...` and a readable `GPS TX (DUMMY): ...` line. The receiving unit must print the identical `LoRa RX: P,1,...` frame followed by `GPS RX (DUMMY): ...` with matching coordinates, sequence, and sender ID. Readable receive output is printed only after the frame checksum passes. This proves that position data crossed the real radio link, not that either unit obtained a real GPS fix. The receiver's parser also prints real app position frames as readable `GPS RX:` lines.

The firmware expects the original E220-900T22D register map where `REG0` is address 02 and `REG2` (channel) is address 04. If your modules use a later command map, the startup check intentionally fails. The exact PCB revision/manual is needed to add that variant safely.

## Wokwi circuit simulation

The project root contains [diagram.json](../diagram.json) and [wokwi.toml](../wokwi.toml). Open this folder in VS Code with the Wokwi extension, then run **Wokwi: Start Simulator** from the command palette to inspect the interactive circuit. The simulated ESP32-DevKitC V4 is Wokwi's stand-in for the physical NodeMCU-32S; use the GPIO numbers in the table above when wiring the actual board. The diagram connects it to an [E220 UART model](../chips/e220.chip.c). Its seven pins appear on one side in Ebyte's documented order, but Wokwi draws a generic symbol rather than the E220 PCB, RF shield, and SMA connector. Wokwi models the ESP32 UART and GPIO signals and this custom chip replies to the firmware's register read/write commands. The chip does not model RF transmission, E220 current draw, or the exact revision of a physical module. Wokwi does not simulate ESP32 Bluetooth.

From the project root in PowerShell, run `./tools/Run-WokwiRouting.ps1`. It compiles the NodeMCU-32S sketch, validates the diagram, then starts Wokwi through MCP and reads its serial output and M0/M1/AUX/TXD/RXD pins. The compiled E220 model is included in [e220.chip.wasm](../chips/e220.chip.wasm); Wokwi's one-time chip compiler download is only needed if you edit and rebuild the model source. Once both binaries exist, `./tools/Run-WokwiRouting.ps1 -SkipBuild` repeats just the diagram and MCP checks. A successful firmware startup prints `E220 ready: 922.125 MHz, 10 dBm`.

## Android app

Install the built [debug APK](../dist/TALAN-Tracker-debug.apk) on both Android phones, or open [android/](../android/) in Android Studio to build it. Pair each phone with its nearby `TALAN-XXXX` relay in Android Bluetooth settings. In the app, choose that paired relay, grant Nearby Devices and precise Location, then tap **Start sharing** while the app is visible. A foreground service and wake lock keep the Bluetooth link and location updates running with the screen off; this consumes more battery. Tap **Stop** or the notification action to end sharing.

The map uses OpenStreetMap tiles through osmdroid. Map tiles need mobile data or Wi-Fi unless already cached; LoRa position exchange itself does not need Internet.

## Data flow

Every five seconds each app sends one bounded position frame with a phone ID, sequence number, timestamp, latitude and longitude in 1e-7 degrees, accuracy in centimeters, and CRC-16/CCITT-FALSE. The ESP32 validates the frame and passes it over its E220 UART. The opposite ESP32 validates it and forwards it over Bluetooth. The receiving app ignores its own ID, rejects malformed frames, updates the peer marker, and marks the position stale after 30 seconds without a new frame.

## Bring-up order

1. Wire and power one relay with its antenna. Confirm `E220 ready` on USB serial.
2. Repeat for the second relay. Pair one phone with each `TALAN-XXXX` Bluetooth device.
3. Install the app on both phones, select the correct paired device, and start sharing.
4. First test both relays a few meters apart outdoors with clear phone sky view. Watch each phone's own and peer markers and the last-received age.

## References

- [E220-900T22D product details](https://www.ebyte.com/product/1076.html)
- [E220-900T22D user manual](https://www.ebyte.com/Uploadfiles/Files/2021-7-6/202176188184448.pdf)
- [Ai-Thinker NodeMCU-32S board specification (working mirror)](https://mischianti.org/wp-content/uploads/2024/02/nodemcu-32s_product_specification.pdf)
- [Ai-Thinker NodeMCU-32 product page](https://en.ai-thinker.com/pro_view-68.html)
- [Android Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions)
- [Android foreground-service location restrictions](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)
