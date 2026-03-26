// ChirpStack v4 decoder for the RAK10701 Field Tester fork.
// Supports:
// - legacy GPS payload on fPort 1
// - label payload on fPort 5
// - bidirectional probe payload on fPort 10

function bytesToHex(bytes) {
  return (bytes || []).map(function (b) {
    return ("0" + (b & 0xff).toString(16)).slice(-2);
  }).join("");
}

function bytesToAscii(bytes, maxLen) {
  var s = "";
  var n = Math.min((bytes || []).length, maxLen);
  for (var i = 0; i < n; i++) {
    if (bytes[i] === 0x00) break;
    s += String.fromCharCode(bytes[i]);
  }
  return s;
}

function decodeCompactGps(bytes) {
  var lonSign = ((bytes[0] >> 7) & 0x01) ? -1 : 1;
  var latSign = ((bytes[0] >> 6) & 0x01) ? -1 : 1;

  var encLat = ((bytes[0] & 0x3f) << 17) +
    (bytes[1] << 9) +
    (bytes[2] << 1) +
    (bytes[3] >> 7);

  var encLon = ((bytes[3] & 0x7f) << 16) +
    (bytes[4] << 8) +
    bytes[5];

  var hdop = bytes[8] / 10;
  var sats = bytes[9];

  return {
    latitude: latSign * (encLat * 108 + 53) / 10000000,
    longitude: lonSign * (encLon * 215 + 107) / 10000000,
    altitude: ((bytes[6] << 8) + bytes[7]) - 1000,
    accuracy: (hdop * 5 + 5) / 10,
    hdop: hdop,
    sats: sats
  };
}

function decodeProbeOutcome(code) {
  switch (code) {
    case 0: return "none";
    case 1: return "uplink_only";
    case 2: return "downlink_ok";
    case 3: return "downlink_timeout";
    case 4: return "uplink_failed";
    case 5: return "gps_invalid";
    default: return "unknown_" + code;
  }
}

function Decode(fPort, bytes, variables) {
  var decoded = {};

  if (fPort === 1) {
    if (!bytes || bytes.length < 10) {
      return {
        error: "fPort 1 payload too short",
        fPort: fPort,
        raw: bytesToHex(bytes || [])
      };
    }

    decoded = decodeCompactGps(bytes);

    var maxHdop = 2;
    var minSats = 5;
    if (!((decoded.hdop < maxHdop) && (decoded.sats >= minSats))) {
      decoded.error =
        "Need more GPS precision (hdop must be <" + maxHdop +
        " & sats must be >= " + minSats + ") current hdop: " +
        decoded.hdop + " & sats:" + decoded.sats;
    }

    return decoded;
  }

  if (fPort === 5) {
    decoded.label = bytesToAscii(bytes || [], 6);
    decoded.label_raw_hex = bytesToHex((bytes || []).slice(0, 6));
    decoded.extra_byte = (bytes && bytes.length >= 7) ? bytes[6] : null;
    decoded.note = "RAK10701-Plus label/CSV reporting payload";
    return decoded;
  }

  if (fPort === 10) {
    if (!bytes || bytes.length < 26) {
      return {
        error: "fPort 10 payload too short",
        fPort: fPort,
        raw: bytesToHex(bytes || [])
      };
    }

    var gps = decodeCompactGps(bytes.slice(6, 16));
    var flags = bytes[17];
    var ackRssiRaw = bytes[22];
    var ackSnrRaw = bytes[23];

    decoded.payload_version = bytes[0];
    decoded.test_mode = bytes[1] === 1 ? "bidirectional" : "legacy";
    decoded.session_id = (bytes[2] << 8) | bytes[3];
    decoded.sample_seq = (bytes[4] << 8) | bytes[5];

    decoded.latitude = gps.latitude;
    decoded.longitude = gps.longitude;
    decoded.altitude = gps.altitude;
    decoded.accuracy = gps.accuracy;
    decoded.hdop = gps.hdop;
    decoded.sats = gps.sats;
    decoded.speed = bytes[16];

    decoded.gps_valid = (flags & 0x01) !== 0;
    decoded.confirmed_uplink = (flags & 0x02) !== 0;

    // Previous sample result, reported in the next uplink.
    decoded.previous_uplink_ok = (flags & 0x04) !== 0;
    decoded.previous_downlink_ok = (flags & 0x08) !== 0;

    decoded.uplink_ok = decoded.previous_uplink_ok;
    decoded.downlink_ok = decoded.previous_downlink_ok;
    decoded.round_trip_ms = (bytes[20] << 8) | bytes[21];
    decoded.downlink_attempts = bytes[19];
    decoded.packet_outcome = decodeProbeOutcome(bytes[18]);
    decoded.ack_gateway_id = bytes[24];

    if (ackRssiRaw > 0) {
      decoded.ack_rssi = ackRssiRaw - 200;
    }
    if (ackSnrRaw > 0) {
      decoded.ack_snr = ackSnrRaw - 32;
    }

    // Alias fields aligned with the analyzer backend.
    decoded.testSessionId = decoded.session_id;
    decoded.testMode = decoded.test_mode;
    decoded.roundTripMs = decoded.round_trip_ms;
    decoded.ackGatewayId = decoded.ack_gateway_id;
    decoded.packetOutcome = decoded.packet_outcome;
    decoded.downlinkAttempts = decoded.downlink_attempts;
    decoded.uplinkOk = decoded.uplink_ok;
    decoded.downlinkOk = decoded.downlink_ok;

    if (!decoded.gps_valid) {
      decoded.error = "GPS invalid";
    }

    decoded.note = "Bidirectional probe reports the previous sample result in the current uplink";
    return decoded;
  }

  return {
    fPort: fPort,
    raw: bytesToHex(bytes || []),
    warning: "No decoder implemented for this fPort"
  };
}

function decodeUplink(input) {
  try {
    var data = Decode(input.fPort, input.bytes, input.variables);
    if (data === null || data === undefined) {
      data = {
        fPort: input.fPort,
        raw: bytesToHex(input.bytes || []),
        warning: "Decode returned null"
      };
    }
    return { data: data };
  } catch (e) {
    return {
      data: {
        fPort: input.fPort,
        raw: bytesToHex(input.bytes || []),
        error: "Decoder exception"
      },
      errors: [String(e && e.message ? e.message : e)]
    };
  }
}
