# IIT Madras jury demonstration

From the repository root, build with `npm run build --prefix frontend` and start `python run.py --jury`. Open [the loopback workspace](http://127.0.0.1:8000), select **Enter Platform**, and click **Explore the Workflow**. This creates an isolated local jury session without a shared password. The walkthrough stays alongside normal navigation.

1. Open **Research centre**. Show the published MoRTH national totals, their units and attribution.
2. Open **Command Centre**. Explain the relationship between scanned roads, fleet passes and the selected scenario.
3. Open **Road Intelligence Map**. Zoom, pan and switch from **Priority** to **Coverage**.
4. Select **Quarry Bend** or the highest-priority road in the current scenario. Inspect repeated observations and the segment explanation.
5. Open **AI Analysis**. Show the labelled simulated road-user history. In **Fleet & Audits**, click **Process Audit Footage**. Watch its OpenCV job complete, then open **AI evidence** and **View GPS traces**. For curves, select the **Curves** map layer.
6. Open **Risk Prioritisation**. Inspect the contributions, missing dimensions, confidence and coverage. Reassess and view the new revision.
7. Open **Speed Intelligence** on SIMULATED_TELEMETRY. Discuss the distribution and operational threshold.
8. Open **Edge Devices**. Register a simulator or select an existing one, start it and inject a speed above its threshold. Disconnect and reconnect it.
9. Inspect battery charge, voltage, solar generation, estimated reserve and autonomy. Change a design value in the power budget for an illustrative comparison.
10. Under **Intervention Planner**, choose a recommended proposal or a treatment category and road. Enter a planning price and save.
11. Assign an engineer and approve the plan. Complete it with a field note. Use the activity record to show that the workflow was persisted.
12. Open **Impact Verification**. Start with a preloaded trial that has before-and-after readings. Change the reporting windows to show sample counts and missing evidence. A newly completed intervention can have no follow-up data yet.

If time permits, create a local training SOS and review an event with an assigned operator and a note. Download a report in CSV and PDF. Generate another scenario with a known seed, refresh and show the saved run in the scenario library. Demo coordinates and telemetry are illustrative. A private session is available for uploading authorised original footage and testing external hardware.
