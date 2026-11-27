# Talan over LoRa

## Current NodeMCU-32S + E220 build

The current two-phone GPS tracker uses **two NodeMCU-32S ESP-32S kits** and **two E220-900T22D modules**. See the [wiring, firmware, Android app, and bring-up guide](docs/E220-tracker.md). The Meshtastic notes below describe a different hardware option.

Two phones exchange short text messages and positions without cellular service, Wi-Fi, or internet. Each phone connects over Bluetooth LE to its own LoRa radio. The radios carry data between the phones.

```text
Phone A ←Bluetooth LE→ Radio A ⇄ LoRa ⇄ Radio B ←Bluetooth LE→ Phone B
```

## First working prototype

Use two compatible Meshtastic radios and the Meshtastic mobile app. This exercises the full offline link before building a custom Talan app or firmware. Meshtastic supports phone pairing, text messages, and position reports over its LoRa mesh. See its [introduction](https://meshtastic.org/docs/introduction/) and [Android connection guide](https://meshtastic.org/docs/software/android/user/connections/).

### Hardware

- Two Meshtastic-compatible radios with Bluetooth LE and antennas, one per phone. Choose radio variants approved for the country where they will be used. A modular [RAK WisBlock starter kit](https://meshtastic.org/docs/hardware/devices/rak-wireless/wisblock/) is one option; many other supported boards work.
- Two phones with the Meshtastic app installed before going offline.
- USB power banks or charged radio batteries for a field test.

### Setup

1. Install compatible Meshtastic firmware on both radios, attach their antennas, and set both to the correct local radio region.
2. Pair each phone to one radio over Bluetooth LE.
3. Put both radios on the same private channel with the same channel key. Keep the channel invitation private; anyone with its key can join that channel.
4. Enable position sharing on both phones or use radios with onboard GPS. Check the app's location permissions and position settings before going offline.
5. Turn off cellular data and Wi-Fi on both phones. Keep Bluetooth and location services enabled.
6. Exchange a short message each way and confirm that each phone sees the other's current position. Move apart and repeat.

Meshtastic documents [channel messages and delivery states](https://meshtastic.org/docs/software/android/user/messages-and-channels/) and [position configuration](https://meshtastic.org/docs/configuration/radio/position/). The mobile app may need a previously cached offline map to show map tiles without internet; coordinates and position packets do not depend on those tiles.

## Talan implementation boundary

If Talan must have its own mobile interface, keep the radio link as a replaceable transport:

| Layer | Responsibility |
| --- | --- |
| Talan mobile app | Compose text, obtain phone position, show peer position and delivery state, store local history |
| Phone-to-radio link | Bluetooth LE connection, reconnect, packet exchange |
| Radio firmware | Queue packets, transmit and receive over LoRa, acknowledge and deduplicate |
| LoRa air link | Short, low-rate packets between radios; no internet gateway required |

For a two-person first version, use direct peer addressing and a shared private key. A packet needs a version, sender ID, recipient ID, message ID, type (`text`, `position`, or `ack`), timestamp, and compact payload. Retry unacknowledged messages with a limit, and mark the UI as *pending*, *sent to radio*, or *acknowledged by peer* rather than claiming delivery too early. Position reports should be rate-limited and user-controlled because airtime and battery are finite.

## Field acceptance test

- Both phones have cellular data and Wi-Fi off throughout the test.
- Text arrives in both directions, with repeated sends producing one visible message per ID.
- Each phone receives a position update from the other while Bluetooth stays connected.
- Disconnect and reconnect one phone's Bluetooth; queued messages recover or show a clear failure.
- Out-of-range messages remain pending or fail visibly, then can be retried after the radios return to range.

## Constraints

LoRa is designed for small, low-rate packets, so this is for short text and occasional positions, not calls, photos, or continuous tracking. Range and latency depend on terrain, antenna placement, radio settings, and local spectrum rules. A phone alone cannot transmit LoRa; each needs an external radio.
