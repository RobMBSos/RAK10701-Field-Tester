## Getting started

### **Step 1. Add the RAKwireless RUI nRF Boards**

1. Open your Arduino IDE, click on **File** > **Preferences**, and copy below url to **Additional Boards Manager URLs**:

   https://raw.githubusercontent.com/RAKWireless/RAKwireless-Arduino-BSP-Index/main/package_rakwireless_com_rui_index.json

2. Click on **Tools** > **Board** > **Board Manager** and Search **RAKwireless RUI nRF Boards** in the Boards Manager.

3. Install version v3.5.1.

### **Step 2. Copy library files (obselete)**

1. The required library files are integrated in the source code folder. It is no longer required to manually copy the files!

### **Step 3. Select your board and port**

1. You'll need to select the entry in the **Tools > Board** menu that corresponds to your Arduino. Selecting the **WisBlock Core RAK4631 Board**.

   Select the serial device of the RAK4631 Board from the **Tools -> Port** menu. This is likely to be COM3 or higher (**COM1** and **COM2** are usually reserved for hardware serial ports). To find out, you can disconnect your **Feild Tester** and re-open the menu; the entry that disappears should be the Arduino board. Reconnect the board and select that serial port.

   **Note:**

   For Mac User, it will be something like `/dev/cu.usbmodem141401`

### **Step 4. Upload the program**

1. Now, simply click the **Upload** button in the environment. Wait a few seconds and if the upload is successful, the message **Done uploading.** will appear in the status bar.

### **Step 5. Enable bidirectional probe mode**

After flashing, open a serial terminal at `115200` baud and use the RUI custom AT command:

- `ATC+PROBEMODE=?`
- `ATC+PROBEMODE=bidirectional`
- `ATC+PROBEMODE=?`

The interval can be adjusted with the existing send-frequency command, for example:

- `ATC+SENDFREQ=30`

This fork is designed to work together with the LoRaWAN analyzer backend in:

- `https://github.com/RobMBSos/rak_cs_analizer`

The analyzer consumes the port `10` uplink, queues the automatic port `11` ack, and exposes the end-to-end results in its `Bidirectional` UI tab.

## Frame format

1. The following Frame format are used:
   **uplink format on port 1:**

| Byte    | Usage                                                        |
| ------- | ------------------------------------------------------------ |
| `0 - 5` | GSP position see [here](https://www.disk91.com/2015/technology/sigfox/telecom-design-sdk-decode-gps-frame/) for details. Decoding see below |
| `6 - 7` | Altitude in meters + 1000m ( 1100 = 100m )                   |
| `8`     | HDOP * 10 (11 = 1.1)                                         |
| `9`     | Sats in view                                                 |

2. When the GPS position is invalid of GPS is disable, the frame is full of 0

## Bidirectional probe mode

This fork adds an optional bidirectional probe mode without changing the legacy mapper payload.

- legacy mapper mode remains on port `1`
- discovery mode remains on port `3`
- bidirectional probe uplink uses port `10`
- bidirectional probe downlink acknowledgement uses port `11`

Use the `ATC+PROBEMODE` command to switch modes:

- `ATC+PROBEMODE=?` returns `legacy` or `bidirectional`
- `ATC+PROBEMODE=legacy`
- `ATC+PROBEMODE=bidirectional`

### Bidirectional uplink format on port 10

| Byte    | Usage |
| ------- | ----- |
| `0` | payload version |
| `1` | probe mode |
| `2 - 3` | session id |
| `4 - 5` | sample sequence |
| `6 - 15` | current GPS payload in the same `10`-byte compact format as port `1` |
| `16` | speed in km/h, clamped to `255` |
| `17` | flags: GPS valid, confirmed uplink, previous uplink ok, previous downlink ok |
| `18` | previous sample outcome |
| `19` | previous sample downlink attempts |
| `20 - 21` | previous sample round trip in ms |
| `22` | previous sample ack RSSI encoded as `rssi + 200` |
| `23` | previous sample ack SNR encoded as `snr + 32` |
| `24` | previous sample ack gateway id/hash |
| `25` | reserved |

The bidirectional payload reports the previous sample outcome because the device only knows whether downlink succeeded after the current uplink has already been sent.

### Bidirectional acknowledgement format on port 11

| Byte    | Usage |
| ------- | ----- |
| `0` | payload version |
| `1 - 2` | echoed session id |
| `3 - 4` | echoed sample sequence |
| `5` | result code |
| `6` | gateway id/hash |

### ChirpStack codec

Use the companion decoder script from this repository:

- `RAK10701-P-L.v1.1.2/RAK10701-P-L.v1.1.2/chirpstack_decoder.js`

That decoder keeps compatibility with:

- legacy GPS uplinks on port `1`
- label payloads on port `5`
- bidirectional probe uplinks on port `10`

The analyzer backend expects the decoder to expose fields such as:

- `session_id`
- `sample_seq`
- `test_mode`
- `uplink_ok`
- `downlink_ok`
- `round_trip_ms`
- `packet_outcome`

### End-to-end workflow

1. Flash this firmware to the field tester.
2. Set `ATC+PROBEMODE=bidirectional`.
3. Install `chirpstack_decoder.js` in ChirpStack.
4. Connect ChirpStack MQTT to the analyzer backend.
5. Run a field test.
6. Validate results in the analyzer:
   - `Bidirectional` tab
   - `Analyzer Auto-ACK Queue`
   - `E2E` map layer

   **downlink response format on port 2:**

| Byte | Usage                         |
| ---- | ----------------------------- |
| `0`  | Sequence ID % 255             |
| `1`  | Min Rssi + 200 (160 = -40dBm) |
| `2`  | Max Rssi + 200 (160 = -40dBm) |
| `3`  | Min Distance step 250m        |
| `4`  | Max Distance step 250m        |
| `5`  | Seen hotspot                  |

​	The distance is calculated from the GPS position and the hotspot position returned by console meta-data. Under 250m value is 250m, over 32km value is 32km. 0 is considered as invalid response

​	The following integration and payload transformation allows to decode the gps position and report is to mapper. Thank you Seb for the contribution.

​	**Dicovery uplink format on port 3 (no ack):**

| Byte    | Usage                                                        |
| ------- | ------------------------------------------------------------ |
| `0 - 5` | GSP position see [here](https://www.disk91.com/2015/technology/sigfox/telecom-design-sdk-decode-gps-frame/) for details. Decoding see below |

​	Discovery is sending 10 messages SF10 on every 40 seconds. All the other information comes from the metadata provided by the network server.


## Decoder for the frame format

​	Such a decoder can be use if you do not want to use my backend to report the coordinate to the helium mapper

​	Create a _Functions_ type _Decoder_ / _Custom Script_ and attach it to a mapper integration callback as it is described in this [helium mapper integration page](https://docs.helium.com/use-the-network/coverage-mapping/mappers-quickstart/)

```js
/*
  Helium console function for LoRaWan Field Tester sending mapping information to mappers backend.

  https://www.disk91.com/2021/technology/lora/low-cost-lorawan-field-tester/

  Result is visible on https://mappers.helium.com/

  Built from information available on:
    https://docs.helium.com/use-the-network/coverage-mapping/mappers-api/
    https://github.com/disk91/WioLoRaWANFieldTester/blob/master/WioLoRaWanFieldTester.ino
    https://www.disk91.com/2015/technology/sigfox/telecom-design-sdk-decode-gps-frame/

  Integration:
    POST https://mappers.helium.com/api/v1/ingest/uplink
*/

function Decoder(bytes, port) { 
  var decoded = {};
  // avoid sending Downlink ACK to integration (Cargo)
  if (port === 1) {
    var lonSign = (bytes[0]>>7) & 0x01 ? -1 : 1;
    var latSign = (bytes[0]>>6) & 0x01 ? -1 : 1;
    
    var encLat = ((bytes[0] & 0x3f)<<17)+
                 (bytes[1]<<9)+
                 (bytes[2]<<1)+
                 (bytes[3]>>7);
  
    var encLon = ((bytes[3] & 0x7f)<<16)+
                 (bytes[4]<<8)+
                 bytes[5];
    
    var hdop = bytes[8]/10;
    var sats = bytes[9];
    
    const maxHdop = 2;
    const minSats = 5;
    
    if ((hdop < maxHdop) && (sats >= minSats)) {
      // Send only acceptable quality of position to mappers
      decoded.latitude = latSign * (encLat * 108 + 53) / 10000000;
      decoded.longitude = lonSign * (encLon * 215 + 107) / 10000000;  
      decoded.altitude = ((bytes[6]<<8)+bytes[7])-1000;
      decoded.accuracy = (hdop*5+5)/10
      decoded.hdop = hdop;
      decoded.sats = sats;
    } else {
      decoded.error = "Need more GPS precision (hdop must be <"+maxHdop+
        " & sats must be >= "+minSats+") current hdop: "+hdop+" & sats:"+sats;
    }
    return decoded;
  }
    return null;
}
```

## RAK10701 Instruction manual

​	Please refer to [documentation](https://docs.rakwireless.com/Product-Categories/WisNode/RAK10701-P/Overview).
