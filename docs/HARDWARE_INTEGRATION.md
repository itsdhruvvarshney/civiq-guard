# Roadside hardware integration

## Offline software integration test

Launch `python run.py --jury`, select **Enter Platform**, and open **Edge Devices**. Register a **Simulator** node on a scenario road. Select it and click **Start**. Inject 95 km/h, then inspect the warning, sensor values and raw normalized packet in **Open diagnostics**. Check **Speed Intelligence** and the **SOS & Incident Centre**. Disconnect, verify the logged transition, then reconnect. Every reading in this route is SIMULATED_TELEMETRY. Estimated battery energy and autonomy use a rated capacity and load. Simulated voltage uses a simple capacity-to-Ah design model.

The hardware integration regression can run independently from the demo. From the repository root run `python -m pytest -q tests/test_product.py -k "physical_gateway or device_controls or radar_frame"`. It sends validated and invalid gateway packets, exercises the published native frame decoder and uses a software serial stream for capture, connection and recording. It requires no physical instruments or vendor services.

## Commission a physical instrument in the private workspace

1. Start the private application and import attributed road geometry. Use an operator account with device and gateway permission. Register the actual device code and bind it to its surveyed segment.
2. Install a compatible pyserial release before disconnecting the machine from the network. Set CIVIQ_SERIAL_PORT, CIVIQ_SERIAL_INTERFACE and CIVIQ_SERIAL_BAUD before startup. Leave the port unset in the isolated scenario workspace.
3. For native HLK-LD2415H ASCII use the manufacturer documented 9600 baud format. Confirm output is km/h and set CIVIQ_RADAR_UNITS=km/h. Select UART or RS485 to match the configured instrument interface. Check the actual board revision, electrical design and isolation with the manufacturer guide before bench connection.
4. For ESP32, send one newline-terminated UTF-8 JSON object as documented in [API contracts](API_CONTRACTS.md). Supply an offset-aware timestamp and the registered device ID. Synchronise clocks. Omit unavailable measurements. The authenticated HTTP route also accepts one telemetry object per POST.
5. Use **Capture serial reading** or **Connect serial monitor**. The UI distinguishes opening a port, awaiting equipment, receiving a valid packet and connection failure. Diagnostics show captured bytes and normalized values. A disconnect timeout is based on received heartbeats. The warning contract expires stale physical readings independently of that heartbeat timeout.

The validator rejects malformed, duplicate, out-of-order, future and out-of-range readings. The threshold is an operational screening threshold. The system records an advisory warning state for a future sign controller. Physical UART/RS485, ESP32, solar, battery sensors and a sign controller require independent bench testing. See the [manufacturer protocol, PDF page 4](https://r0.hlktech.com/download/HLK-LD2415H-24G/1/HLK-LD2415H%E6%B5%8B%E9%80%9F%E9%9B%B7%E8%BE%BE%E8%A7%84%E6%A0%BC%E4%B9%A6%E5%8F%8A%E5%8D%8F%E8%AE%AE%28%E2%89%A5180m%29240302.pdf#page=4).
