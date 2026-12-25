# CIVIQ GUARD

**Scan Wide. Deploy Narrow. Make Every Road Safer.**

CIVIQ GUARD is an evidence-driven road-safety intelligence platform. It is designed to help authorities find rural highway sections that may need attention, understand why those sections deserve attention, and prioritise suitable safety improvements.

The project is being developed for **Theme 01: Safer Speeds on Rural Roads and Highways** of the IIT Madras Road Safety Hackathon 2027.

This document explains the project in simple language, describes the intended system, documents the current software prototype, and gives setup instructions.

---

## Table of contents

1. [The idea in simple words](#1-the-idea-in-simple-words)
2. [The problem we want to solve](#2-the-problem-we-want-to-solve)
3. [Our solution](#3-our-solution)
4. [How the complete system works](#4-how-the-complete-system-works)
5. [The three road-analysis engines](#5-the-three-road-analysis-engines)
6. [Risk priority and evidence confidence](#6-risk-priority-and-evidence-confidence)
7. [Engineering recommendations](#7-engineering-recommendations)
8. [Roadside warning node and college prototype](#8-roadside-warning-node-and-college-prototype)
9. [Emergency support and SOS](#9-emergency-support-and-sos)
10. [What the current website can do](#10-what-the-current-website-can-do)
11. [What is not connected yet](#11-what-is-not-connected-yet)
12. [System architecture](#12-system-architecture)
13. [Technology stack](#13-technology-stack)
14. [Repository structure](#14-repository-structure)
15. [Requirements](#15-requirements)
16. [Installation and setup](#16-installation-and-setup)
17. [How to use the application](#17-how-to-use-the-application)
18. [API overview](#18-api-overview)
19. [Database and stored data](#19-database-and-stored-data)
20. [Testing](#20-testing)
21. [Safety, privacy and technical limitations](#21-safety-privacy-and-technical-limitations)
22. [Development roadmap](#22-development-roadmap)
23. [Expected impact and evaluation](#23-expected-impact-and-evaluation)
24. [Project status](#24-project-status)

---

## 1. The idea in simple words

Imagine a long rural highway. It may have hundreds of kilometres of road, but only a few places may be especially risky.

For example:

- One bend may be difficult to see at night.
- Cattle may repeatedly walk onto the road at one location.
- Pedestrians may regularly cross near a village.
- A curve may need better warning signs.
- Vehicles may approach a particular section too fast.

Installing cameras, sensors and expensive smart poles along the entire highway would cost a lot of money.

CIVIQ GUARD takes a different approach:

1. Use authorised cameras and GPS from vehicles that already travel on roads, such as buses or highway patrol vehicles.
2. Study the recorded road footage and available road-location information.
3. Find repeated signs of possible danger.
4. Give each road section a transparent priority score.
5. Keep the quality of the evidence separate from the risk score.
6. Recommend suitable improvements for locations that need attention.
7. Consider roadside warning devices only at selected locations after field checks.
8. Compare safety indicators after an intervention to understand whether conditions improved.

This is the meaning of our approach:

- **SCAN WIDE:** Observe a large road network using existing mobility.
- **DEPLOY NARROW:** Focus engineering work and roadside equipment on locations that have evidence of needing attention.

CIVIQ GUARD is a decision-support system. It helps road authorities investigate and prioritise road-safety work. It does not replace traffic engineers, road surveys or authorised government decisions.

---

## 2. The problem we want to solve

Rural roads and highways can have several risk conditions.

| Road condition | Why it matters |
| --- | --- |
| Sharp or difficult curves | Drivers may not see the road ahead early enough. |
| Poor night visibility | Road users, animals, signs or road edges may be difficult to notice. |
| Headlight glare | Bright light can reduce useful detail in a camera image. |
| Pedestrians near traffic | People may be exposed to moving vehicles, especially near villages and schools. |
| Animals on the road | Livestock crossing or standing in the carriageway can create a hazard. |
| Inadequate warning signs | Drivers may not receive enough information before a curve or other road condition. |
| High approach speeds | A vehicle may reach a difficult road section too quickly for the conditions. |

There are two important limitations in many traditional approaches:

- Accident records mainly tell authorities about incidents that have already happened.
- Installing expensive monitoring infrastructure everywhere may not be practical.

The project focuses on finding measurable warning signs before a serious crash occurs.

---

## 3. Our solution

CIVIQ GUARD combines road video, location information, computer vision, image processing, map geometry and explainable risk prioritisation.

The system is designed for authorised outward-facing camera footage and GPS observations collected by existing transport or patrol vehicles. If an existing fleet system cannot provide data, a separately authorised camera and GPS audit unit could be used.

The system studies three main types of evidence:

1. **What is visible on the road:** vehicles, pedestrians, cyclists and animals that a supported detection model can identify.
2. **How visible the road appears:** image measurements such as brightness, underexposure, glare and contrast.
3. **What the road looks like on a map:** possible sharp bends identified from available road geometry.

These observations can be brought together at road-segment level. CIVIQ GUARD then calculates a configurable risk-priority score and stores evidence confidence separately.

The final output is not simply a red mark on a map. It should explain:

- Which road segment needs investigation.
- What evidence contributed to its priority.
- How strong or limited that evidence is.
- What a road engineer should inspect.
- What possible intervention may be suitable.
- What should be measured after the intervention.

### The main novelty

CIVIQ GUARD connects **road-risk discovery to engineering action and later verification** in one workflow.

---

## 4. How the complete system works

The proposed system has five stages.

### Stage 1: SCAN WIDE

**Purpose: collect road observations.**

An authorised bus, patrol vehicle or independent audit vehicle travels along a road.

It may collect:

- Outward-facing road video.
- GPS coordinates.
- Date and time.
- Vehicle or audit-run identifier.
- Camera identifier.

The video can be stored locally and uploaded later. This is useful where internet connectivity is weak.

The project does not assume that a government bus or police fleet already provides an API. Any real fleet integration requires permission and a confirmed technical interface.

### Stage 2: ANALYSE

**Purpose: understand what the collected evidence shows.**

The video and road geometry are examined by three analysis engines:

- Road-user detection and tracking.
- Night visibility and glare analysis.
- GIS-based curve-risk screening.

Each engine produces observations with source information and limitations.

### Stage 3: PRIORITISE

**Purpose: decide which road sections should be investigated first.**

Observations are grouped by road segment. Repeated observations are more useful than treating every video frame as a separate incident.

The system calculates:

- A risk-priority score.
- A separate evidence-confidence value.
- The factors that contributed to the score.

A high score means that a segment should receive higher attention in the prioritisation process. It does not mean that a crash is certain or that the score is a crash probability.

### Stage 4: DEPLOY NARROW

**Purpose: propose a suitable improvement at a selected location.**

A high-priority location is first checked by people and qualified road engineers.

Depending on the verified problem, possible actions may include:

- Curve warning signs.
- Chevron signs or delineators.
- Reflective signage.
- Road-marking inspection or improvement.
- Pedestrian crossing and speed-management assessment.
- Radar-based speed-feedback warning equipment.

A roadside device is not automatically installed just because a segment receives a high score. Site verification, engineering approval, road-authority permission and an appropriate design are required.

### Stage 5: VERIFY

**Purpose: check whether the intervention made a difference.**

After an approved improvement, the road can be observed again.

Possible before-and-after indicators include:

- Vehicle-speed distribution, where calibrated measurement is available.
- Percentage of vehicles above the applicable speed threshold.
- Repeated road-user hazard indicators.
- Night visibility measurements.
- Warning-node uptime and activation records.
- Completion of identified road improvements.

The comparison should use similar observation conditions and account for traffic volume, time, weather and other relevant changes.

---

## 5. The three road-analysis engines

The analysis layer is the technical core of CIVIQ GUARD.

### Engine A: Road-user detection and tracking

**Planned model:** YOLOv8n with ByteTrack.

YOLO is an object-detection model. It examines an image and identifies objects that belong to classes it has learned.

ByteTrack helps associate detections across video frames. This allows the system to keep track of an object as it moves through a clip.

The initial model is based on pretrained COCO classes. Relevant classes include:

- Person.
- Bicycle.
- Car.
- Motorcycle.
- Bus.
- Truck.
- Cow.
- Horse.
- Sheep.

The exact classes available depend on the model weights being used.

#### What this engine can help us observe

- Counts of detected road users by class.
- Presence of pedestrians and cyclists.
- Presence of animals.
- Road-region occupancy when a road region of interest is defined.
- Repeated exposure patterns across independent audit runs, after aggregation logic is implemented.
- Detection confidence and supporting evidence frames when those outputs are saved.

#### Example

Suppose a permitted road video shows motorcycles and cattle in the same defined road region.

The system may record a **road-user exposure or conflict candidate** for review.

It must not automatically call this a verified near-miss. A bounding-box overlap in a moving-camera image is not enough to prove a physical near-collision.

#### Important model limitations

- The standard COCO model does not provide dedicated tractor or pothole classes.
- Pothole detection and faded-sign OCR are not claimed as completed features.
- Model results must be checked on suitable Indian-road footage.
- A detection is not automatically a verified hazard.
- Exact time-to-collision, accident probability and vehicle speed are not calculated from uncalibrated moving-camera footage.

**Current repository status:** An optional YOLO + ByteTrack analysis function and API endpoint are present. The optional Ultralytics package and a suitable `models/yolov8n.pt` file are required. Detection is not enabled by default.

### Engine B: Night visibility and headlight glare analysis

**Technology:** OpenCV and NumPy.

This engine measures properties of video frames. It does not need a custom-trained AI model for the basic image measurements.

It can calculate:

| Measurement | Simple explanation |
| --- | --- |
| Mean luminance | Average brightness of the image or selected road region. |
| Underexposure ratio | Percentage of pixels below a selected brightness threshold. |
| Glare ratio | Percentage of pixels matching a configured bright, low-saturation condition. |
| Local contrast | How much brightness varies across the analysed pixels. |
| Blur indicator | A measure based on image sharpness, using Laplacian variance in the current implementation. |

These measurements can help compare clips or identify periods that deserve manual inspection.

#### Example

A night clip may contain low average brightness, a high underexposure ratio, bright glare areas and low local contrast. The system can report these values as photometric visibility indicators.

#### What this engine does not claim

A camera image alone does not tell us that a driver can see exactly 40 metres ahead. The current measurements are not stopping sight distance, certified visibility distance or a certified road-safety grade.

The current implementation analyses the **whole video frame**. It does not yet use a manually defined road-region mask. Buildings, sky, reflections and other parts of the image can affect whole-frame measurements.

Camera exposure, weather, shadows, headlights and camera quality can also affect the results. Thresholds need testing and calibration on labelled clips.

**Current repository status:** Video upload and actual OpenCV frame sampling are implemented. The API stores the measured metrics with the audit.

### Engine C: GIS curve-risk screening

**Purpose:** find road bends that may deserve a closer engineering survey.

The project uses road geometry supplied as GeoJSON. The geometry may come from OpenStreetMap or another permitted and verified source.

A curve-screening method can estimate local curvature using three consecutive points.

For points \(P_1\), \(P_2\) and \(P_3\):

\[
R = \frac{abc}{4A}
\]

Where:

- \(a\), \(b\) and \(c\) are the three side lengths of the triangle.
- \(A\) is the area of that triangle.
- \(R\) is the estimated local curve radius.

A smaller estimated radius can indicate a sharper bend.

The current screening implementation uses a local metric conversion for the supplied GeoJSON coordinates and checks consecutive point triplets. Candidate thresholds are screening settings, not road-design standards.

#### Example output

- Classification: Potential sharp curve.
- Estimated radius: screening estimate.
- Status: Field survey required.

#### Why field verification is necessary

OpenStreetMap geometry is not automatically a surveyed road measurement. Results can be affected by map accuracy, the number and spacing of geometry points, coordinate conversion, road alignment and map simplification.

A safe-speed calculation also needs suitable engineering inputs, including verified curve radius, superelevation and side-friction assumptions. Those values must not be guessed.

CIVIQ GUARD therefore uses mapped geometry to identify **candidate curves for investigation**, not to publish a certified safe speed.

**Current repository status:** A GeoJSON upload and curve-screening API endpoint are implemented. The system returns candidate bends and a field-survey warning.

---

## 6. Risk priority and evidence confidence

The three analysis engines produce different kinds of information. CIVIQ GUARD needs a clear way to combine them without hiding how the result was produced.

### Risk-priority score

The initial configurable formula from the project specification is:

\[
R = 0.30H + 0.25V + 0.20G + 0.15E + 0.10L
\]

Each component is normalised to a 0 to 100 scale:

| Symbol | Meaning |
| --- | --- |
| H | Repeated road-user hazard indicator |
| V | Night visibility deficit |
| G | Mapped curve-severity indicator |
| E | Vulnerable road-user exposure indicator |
| L | Verified local or historical risk evidence |

The weights add up to 1.00, so the result remains on a 0 to 100 scale when all components are on that scale.

The weights are initial configurable values. They are not validated crash-probability coefficients. They need testing and recalibration with field evidence.

The current API exposes a risk-score calculation endpoint. It returns the score, risk band, weights and a notice explaining that the result is a priority index, not an accident probability.

### Evidence confidence is separate

Risk and confidence answer two different questions.

- **Risk priority:** How much attention does this road segment appear to need?
- **Evidence confidence:** How strong and dependable is the information supporting that assessment?

| Risk priority | Evidence confidence | Meaning |
| --- | --- | --- |
| High | High | Strong candidate for priority field investigation. |
| High | Low | Potentially important, but more observations or inspection are needed. |
| Low | High | Continue routine monitoring. |
| Low | Low | Evidence is limited. Avoid strong conclusions. |

Evidence confidence may consider the number of independent audit runs, observation days, video quality, GPS accuracy, consistency of repeated observations and number of independent evidence sources.

Confidence is not the probability that a crash will happen.

### Avoiding duplicate observations

A video can contain many frames of the same object or event. Those frames must not be counted as many independent hazards.

The intended aggregation policy groups observations using information such as road segment, audit run, event type, time window and spatial proximity.

Repeated observations from independent audit runs are more meaningful than repeated frames from one clip.

---

## 7. Engineering recommendations

CIVIQ GUARD is intended to help answer a practical question:

**Once a road section has been flagged, what should someone inspect or improve?**

The recommendation engine should connect each proposed action to evidence and engineering review.

| Evidence found | Possible next action |
| --- | --- |
| Candidate sharp curve and missing warning signs | Survey the curve and inspect warning-sign and chevron requirements. |
| Repeated animal presence | Review animal-crossing patterns, warning signs and local visibility. |
| Repeated pedestrian exposure | Assess crossing facilities and speed-management needs. |
| Poor night contrast and sign visibility | Inspect reflective signs and road markings. |
| Verified excessive approach speeds | Consider calibrated radar speed-feedback equipment and approved speed-management measures. |
| Difficult junction visibility | Conduct a junction visibility and conflict-point audit. |

These are proposed actions, not automatic engineering instructions.

### Preliminary cost estimates

The current application includes editable intervention quantities and planning unit costs. It calculates a preliminary total from quantity multiplied by unit cost.

These values are for planning and demonstration only.

A proper Bill of Quantities (BOQ) needs verified site measurements, applicable standards, the local Schedule of Rates, supplier quotations and engineering approval. The application does not claim to generate a procurement-ready BOQ.

---

## 8. Roadside warning node and college prototype

The long-term CIVIQ GUARD concept includes a targeted roadside speed-warning node.

The intended field version may contain:

- A speed-capable radar sensor.
- An ESP32 controller.
- An amber warning beacon.
- An optional speed-feedback display.
- Solar panel, battery and charge-management hardware.
- A weather-resistant enclosure.
- A communication link for event and health updates.

A calibrated fixed-location radar is more appropriate for speed measurement than trying to calculate enforcement-grade speed from a moving bus camera.

A warning device should use valid sensor readings, direction checks, stable measurements, an approved speed threshold and sensor-health checks before activating a warning. It is a prevention and feedback concept, not an automatic challan system.

### College-level physical prototype

The first college demonstration does not need a complete solar roadside pole.

A small USB-powered bench prototype can demonstrate the connection between software logic and a physical output.

| Component | Demonstration purpose |
| --- | --- |
| ESP32 development board | Runs the small controller program. |
| Yellow LED | Represents the roadside warning beacon. |
| Buzzer | Gives an audible warning. |
| Push button | Can represent a manual SOS input. |
| Optional sensor | Supplies a real input for the demonstration. |
| Breadboard and jumper wires | Connect the components. |
| USB cable | Powers the board. |

The demonstration can send a test event to the node logic and activate the physical LED. If a real radar sensor is not connected, the input must be labelled as simulated.

An ultrasonic sensor can be used for a simple tabletop proximity demonstration, but it is not a vehicle-speed radar and must not be described as one.

### Solar power

Solar power is part of the **long-term roadside deployment concept**, not a requirement for the college bench prototype.

The college prototype can run from USB. Solar panels, batteries and charge controllers can be considered later if a field-ready node is developed.

### Two future node variants

**Node A: Prevention-only smart pole**

A radar-based speed-feedback and warning unit for selected locations.

**Node B: Camera sentinel pole**

A more advanced option for selected critical locations. It may include low-light camera evidence, a local recording buffer and an SOS button. It should not be installed everywhere because cameras, storage, communications and computing increase cost and power requirements.

The ESP32 is a controller for sensor inputs and outputs. It is not intended to run YOLO video inference.

**Current repository status:** The current code reports radar as not connected. A physical ESP32, radar sensor and serial bridge are not yet integrated into the repository. Any node data shown as a fixture or test event must be labelled accordingly.

---

## 9. Emergency support and SOS

Emergency support is a secondary safety layer. The main project focus remains proactive rural road-risk discovery and speed safety.

The longer-term design includes a manual SOS button, a unique roadside-node identifier, location and timestamp information when available, an evidence snapshot request when an authorised camera is available, a control-room review queue, human verification before an official response and local event queuing if the network is unavailable.

A camera-based incident detector may eventually create an incident candidate. A human should review it before it is treated as a confirmed incident.

The system must not automatically dispatch an ambulance or police unit without an authorised integration and approved operating process.

**Current repository status:** The API can create a local test SOS record and list incident records. The test SOS action does not contact 112, police, an ambulance, a hospital or any other external service.

---

## 10. What the current website can do

The current repository contains a working local web application with a React frontend and FastAPI backend.

### Road Intelligence

The backend stores road-segment records and their risk information. The frontend presents the road intelligence view and segment details.

The first-run database contains illustrative segment records. They are labelled as demo fixtures and must not be mistaken for actual surveyed road sections.

GeoJSON can be uploaded for curve screening. The current map and sample records should not be treated as verified field coordinates unless real geometry has been supplied and checked.

### Risk Analysis

A user can upload an authorised road video.

The backend:

1. Checks the file extension and upload size.
2. Saves the video locally.
3. Creates an audit record.
4. Samples frames from the video using OpenCV.
5. Calculates image measurements.
6. Stores the analysis result with the audit.

Supported upload extensions in the current backend are MP4, MOV, AVI, MKV and WEBM. The prototype upload limit is 250 MB.

The current OpenCV analysis uses whole-frame measurements. It does not yet use a manually defined road-region mask.

The optional YOLO + ByteTrack endpoint is separate from the photometric analysis endpoint. It requires the optional package and local model weights.

### Risk scoring

The backend exposes a calculation endpoint for the configurable weighted risk-priority formula. It returns a priority score, a risk band and the separately supplied evidence-confidence value.

### Engineering interventions

The backend stores proposed interventions. The application can update intervention quantities, unit costs and workflow status.

Supported statuses include Proposed, Awaiting Field Verification, Approved, Deployed and Rejected.

Changing a status in the prototype is a local record update. It does not send a work order to a road authority or confirm that work has physically happened.

### Incidents and SOS

The backend stores incident records and supports status updates for review.

The test SOS endpoint creates a local record only. It does not notify an emergency service.

### Reports

The backend provides a CSV export of stored road segments and a summary report endpoint. The frontend also supports browser printing or saving a report as PDF where available.

### Local data refresh

The frontend requests updated information from the backend periodically. The backend uses SQLite to persist the prototype's records.

---

## 11. What is not connected yet

It is important to distinguish a working software feature from a proposed future integration.

| Capability | Current status |
| --- | --- |
| React dashboard | Implemented |
| FastAPI backend | Implemented |
| SQLite storage | Implemented |
| Road-segment and risk records | Implemented with illustrative first-run fixtures |
| Road-video upload | Implemented |
| OpenCV whole-frame visibility measurements | Implemented |
| GeoJSON curve screening | Implemented |
| Risk-priority calculation endpoint | Implemented |
| Intervention records and status updates | Implemented |
| Local test SOS and incident review records | Implemented |
| YOLO + ByteTrack | Optional and not enabled by default |
| GPS synchronisation with video timestamps | Not integrated |
| Repeated independent audit-run aggregation | Further implementation required |
| Verified real-world road geometry | Requires supplied and checked GeoJSON or survey data |
| ESP32 hardware connection | Not integrated |
| Radar speed measurement | Not connected |
| Solar power system | Not built |
| Government fleet camera or GPS integration | Not connected |
| Police, hospital or ambulance integration | Not connected |
| Real field deployment | Not completed |

The dashboard may contain sample values so that the interface can be explored on first launch. These values are not proof of a real road audit.

---

## 12. System architecture

### Intended end-to-end architecture

```text
AUTHORISED ROAD VIDEO + AVAILABLE GPS
                 |
                 v
        MOBILE ROAD AUDIT
                 |
                 v
       VIDEO AND GEO DATA
                 |
                 v
     +-----------+-----------+
     |           |           |
     v           v           v
 ROAD-USER    NIGHT       CURVE
 DETECTION    VISIBILITY  SCREENING
 YOLO +       OpenCV      GeoJSON /
 ByteTrack                OSM geometry
     |           |           |
     +-----------+-----------+
                 |
                 v
       ROAD-SEGMENT EVIDENCE
                 |
                 v
       RISK PRIORITY SCORE
       + EVIDENCE CONFIDENCE
                 |
                 v
      ENGINEERING REVIEW
                 |
                 v
       TARGETED INTERVENTION
                 |
                 v
       VERIFY AFTER CHANGE
```

The roadside warning node is a targeted intervention branch. It is not required to be installed on every road.

### Current software architecture

```text
React + Vite Frontend
        |
        | HTTP requests
        v
FastAPI Backend
        |
        +---- OpenCV video analysis
        |
        +---- GeoJSON curve screening
        |
        +---- Risk calculation
        |
        +---- Incident and intervention routes
        |
        v
SQLAlchemy
        |
        v
SQLite Database
        |
        +---- Audit records
        +---- Road segments
        +---- Road events
        +---- Interventions
        +---- Incidents

Local filesystem
        |
        +---- Uploaded road videos
        +---- Geometry screening output
        +---- Other local evidence
```

---

## 13. Technology stack

| Technology | Where it is used | Why it is used |
| --- | --- | --- |
| Python | Backend and analysis | Main language for API and computer-vision work. |
| FastAPI | Backend API | Receives requests and connects the frontend to analysis functions. |
| SQLAlchemy | Database access | Maps Python objects to stored database records. |
| SQLite | Local database | Simple storage without a separate database server. |
| React | Frontend | Builds the dashboard interface. |
| Vite | Frontend development server | Runs the React application during development. |
| Leaflet / React-Leaflet | Maps | Displays map-based road information. |
| OpenCV | Video and image processing | Measures brightness, glare, contrast and blur indicators. |
| NumPy | Numerical operations | Helps calculate image and risk measurements. |
| YOLOv8n | Optional object detection | Detects supported road-user classes when configured. |
| ByteTrack | Optional object tracking | Associates detections across video frames. |
| GeoJSON | Road geometry input | Stores geographic features in a portable format. |
| OSMnx | Future / preparation workflow | Can help prepare road-network geometry from OpenStreetMap. |
| ESP32 C++ | Planned hardware firmware | Controls physical warning outputs and sensor inputs. |

The current repository uses a local GeoJSON screening implementation. OSMnx is part of the wider project direction and can be added to a road-network preparation workflow.

---

## 14. Repository structure

The current repository is intentionally smaller than the full long-term architecture.

```text
civiq-guard/
|
|-- backend/
|   |-- __init__.py
|   |-- database.py
|   |-- engines.py
|   |-- main.py
|   |-- models.py
|   |-- schemas.py
|
|-- data/
|   |-- geometry/
|       |-- .gitkeep
|
|-- frontend/
|   |-- src/
|   |   |-- App.jsx
|   |   |-- main.jsx
|   |   |-- styles.css
|   |
|   |-- index.html
|   |-- package.json
|   |-- package-lock.json
|   |-- vite.config.js
|   |-- .env.example
|
|-- models/
|   |-- .gitkeep
|
|-- tests/
|   |-- test_api.py
|   |-- test_engines.py
|
|-- .env.example
|-- .gitignore
|-- README.md
|-- requirements.txt
|-- run.py
```

### What the important files do

- `backend/main.py`: Creates the FastAPI application and defines API routes for health, segments, events, audits, video upload, analysis, interventions, incidents, SOS, geometry and reports.
- `backend/database.py`: Creates the SQLite database connection and database session.
- `backend/models.py`: Defines the database tables for segments, audits, events, interventions and incidents.
- `backend/schemas.py`: Defines and validates request data used by the API.
- `backend/engines.py`: Contains the current analysis functions for visibility, curve screening, risk scoring and optional YOLO + ByteTrack detection.
- `frontend/src/App.jsx`: Main React application and dashboard interface.
- `frontend/src/main.jsx`: Starts the React application.
- `frontend/src/styles.css`: Application styling.
- `frontend/.env.example`: Example frontend API address.
- `requirements.txt`: Python package requirements.
- `run.py`: Starts the local backend and frontend together when dependencies are installed.
- `tests/`: Automated tests for API behaviour and analysis functions.
- `data/`: Local data such as uploaded videos and geometry output. Runtime data is not committed.
- `models/`: Location for optional local model weights. Model weights are not included in the repository.

---

## 15. Requirements

Install the following before running the project:

- Python 3.11 or later.
- Node.js 20 or later.
- npm.
- Git.
- A modern web browser.

A laptop is sufficient for the current software prototype. A dedicated GPU is not required for the basic API, OpenCV measurements or dashboard. Optional YOLO inference performance depends on the computer and model configuration.

---

## 16. Installation and setup

These instructions are for macOS, Windows and Linux. Commands are shown from the repository root unless a step says otherwise.

### Step 1: Clone the repository

```bash
git clone https://github.com/itsdhruvvarshney/civiq-guard.git
cd civiq-guard
```

### Step 2: Create a Python virtual environment

A virtual environment keeps this project's Python packages separate from other projects.

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

**Windows PowerShell:**

```powershell
py -3 -m venv .venv
.venv\Scripts\Activate.ps1
```

When the environment is active, the terminal usually shows `.venv` at the beginning of the prompt.

### Step 3: Install Python packages

```bash
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### Step 4: Install frontend packages

Open a second terminal. Move into the frontend folder:

```bash
cd frontend
npm install
```

### Step 5: Configure the frontend API address

The frontend needs to know where the backend is running.

Inside the `frontend` folder, create a local file named `.env.local` with:

```env
VITE_API_BASE=http://127.0.0.1:8000/api
```

The repository includes `frontend/.env.example` as a reference. Keep `.env.local` on your own computer. It is excluded from Git.

If you start the backend on a different port, change the URL to match it. For example, if the backend uses port 8001:

```env
VITE_API_BASE=http://127.0.0.1:8001/api
```

### Step 6: Start the backend

From the repository root, with the Python virtual environment active:

```bash
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

The backend should be available at:

- API health: http://127.0.0.1:8000/api/health
- Interactive API documentation: http://127.0.0.1:8000/docs

Keep this terminal running.

### Step 7: Start the frontend

In the second terminal, inside the `frontend` folder:

```bash
npm run dev
```

Open the website:

http://localhost:5173

Keep this terminal running too.

### Step 8: Optional combined start

After Python and frontend dependencies have been installed, the repository includes a helper command:

```bash
python run.py --demo
```

Run it from the repository root. It starts the backend on port 8000 and the Vite development server. Do not run this command while separate backend and frontend servers are already using those ports.

Press `Ctrl+C` to stop the services started by this helper.

### If a port is already in use

If the terminal reports that port 8000 or 5173 is already in use, a server may already be running.

Do not start duplicate copies. Check the existing terminal windows first. If you intentionally use another backend port, update `VITE_API_BASE` to the same port and restart the frontend so it reads the new setting.

---

## 17. How to use the application

### A. Open the dashboard

Start the backend and frontend, then open:

http://localhost:5173

The dashboard requests data from the local API.

The first run creates sample records in the local SQLite database. These records are labelled as illustrative demo fixtures.

### B. Check the API connection

Open the health endpoint:

http://127.0.0.1:8000/api/health

A healthy response includes a status of `ok`.

The response also reports whether optional YOLO weights are available and clearly indicates that radar and dispatch integrations are not connected.

### C. Upload a road video

1. Open the Risk Analysis area in the application.
2. Choose an authorised road video.
3. Upload the file.
4. Start the analysis.
5. Review the sampled-frame measurements and their limitations.

Supported upload extensions in the current backend are MP4, MOV, AVI, MKV and WEBM. The prototype upload limit is 250 MB.

Use a video that you own, recorded yourself with permission, or are allowed to use. Prefer outward-facing road footage. Do not upload private passenger footage or material that you do not have permission to process.

The current analysis calculates photometric indicators. It does not automatically produce exact vehicle speeds or verified near-miss events.

### D. Screen road geometry

1. Prepare a valid GeoJSON file.
2. Open the Road Intelligence area.
3. Use the GeoJSON import action.
4. Upload a GeoJSON `Feature` or `FeatureCollection` containing `LineString` or `MultiLineString` road geometry.
5. Review the curve candidates and field-survey notice.

The current backend accepts GeoJSON coordinates in longitude, latitude order, as defined by the GeoJSON format.

### E. Review risk information

Use the road-segment records to inspect the segment identifier, risk score and band, evidence confidence, risk-factor contributions, source, geometry status and associated road events.

Remember that first-run values are illustrative. Replace them with verified observations before making real-world conclusions.

### F. Review proposed interventions

Intervention records include a title, category, quantity, unit cost, estimated cost, status and explanation of the basis.

Changing the quantity or status updates the local database record. It does not order equipment or notify a government authority.

### G. Test the SOS workflow

The SOS endpoint can create a local test incident. Use it only to demonstrate the review workflow.

It does not call an emergency number or contact a person or service.

---

## 18. API overview

The backend exposes interactive documentation at:

http://127.0.0.1:8000/docs

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/` | Basic API information. |
| GET | `/api/health` | Check backend health and integration availability. |
| GET | `/api/overview` | Return dashboard summary information. |
| GET | `/api/segments` | List stored road segments. |
| GET | `/api/segments/{segment_id}` | Get one segment with its events and interventions. |
| GET | `/api/events` | List stored road events. |
| GET | `/api/audits` | List video audit records. |
| POST | `/api/audits/upload` | Upload a road video. |
| POST | `/api/audits/{audit_id}/analyse` | Run OpenCV visibility analysis. |
| POST | `/api/audits/{audit_id}/detect` | Run optional YOLO + ByteTrack analysis when configured. |
| GET | `/api/interventions` | List intervention records. |
| PATCH | `/api/interventions/{intervention_id}` | Update intervention quantity, cost or status. |
| GET | `/api/incidents` | List incident records. |
| POST | `/api/incidents/sos` | Create a local test SOS record. |
| PATCH | `/api/incidents/{incident_id}` | Update an incident review status. |
| POST | `/api/geometry/screen` | Screen uploaded GeoJSON for curve candidates. |
| POST | `/api/risk/score` | Calculate the configurable risk-priority score. |
| GET | `/api/reports/export.csv` | Export stored segment records as CSV. |
| GET | `/api/reports/summary` | Return a summary of stored prototype data. |

The exact request and response fields can be inspected in the interactive API documentation. FastAPI generates this documentation from the current code.

---

## 19. Database and stored data

The backend uses SQLite.

The database file is created locally at:

```text
data/civiq_guard.db
```

The current database models include:

| Table | What it stores |
| --- | --- |
| `segments` | Road-segment details, priority score, risk band, confidence and source. |
| `audits` | Uploaded video details, processing status and analysis result. |
| `road_events` | Observed or illustrative road events linked to segments. |
| `interventions` | Proposed improvements, quantities, planning costs and status. |
| `incidents` | Incident review and local test SOS records. |

Uploaded videos are stored under `data/videos/`.

The geometry screening output is stored under `data/geometry/`.

The database, uploaded videos, generated evidence and local model weights are excluded from Git. This prevents large, private or machine-specific runtime files from being committed accidentally.

---

## 20. Testing

Automated tests are included in the `tests/` folder.

From the repository root, activate the virtual environment and run:

```bash
python -m pytest -q
```

The tests cover API behaviour and analysis-engine functions.

A successful test run checks the code paths covered by those tests. It does not prove that the system has been validated on real highways or that its AI results are suitable for operational decisions.

Before a field pilot, additional tests are needed for video quality, different road conditions, GPS accuracy, independent audit runs, model precision and recall, false warnings and hardware reliability.

---

## 21. Safety, privacy and technical limitations

Road-safety systems can influence real-world decisions. For that reason, CIVIQ GUARD must be careful about what it measures and what it claims.

### No exact crash prediction

The priority score is a decision-support index. It is not a probability that an accident will happen.

### No exact speed from a moving bus camera

A moving camera is useful for road-user observations. It is not treated as an enforcement-grade speed measurement device.

Actual speed-feedback interventions need an appropriate calibrated roadside measurement system.

### No certified safe speed from map geometry alone

OpenStreetMap or GeoJSON curve screening does not provide every engineering parameter needed to calculate a safe design speed. A qualified engineer must verify the site and applicable standards.

### No automatic near-miss claims

A detection or image overlap is a candidate observation. It is not automatically a verified near-miss or collision.

### No unsupported AI classes

The current pretrained model's supported classes must be respected. Tractor, pothole and faded-sign detection are not claimed as completed capabilities.

### No false deployment claims

The project does not claim that government fleets, police cameras, radar poles, hospitals, ambulances or emergency dispatch systems are already connected.

### Human review

Engineering recommendations and incident candidates require appropriate human review. The system is intended to support authorised people, not replace them.

### Camera and data privacy

Any real deployment should:

- Use authorised outward-facing cameras.
- Avoid recording inside passenger cabins.
- Avoid face recognition and number-plate recognition.
- Limit access to stored footage.
- Redact identifying information from shared evidence where possible.
- Define data-retention and deletion rules.
- Obtain permission from the vehicle or fleet owner.
- Secure uploads, stored files and user access before operational use.

### No emergency dispatch

The current SOS function creates a local test record only. It does not contact emergency services.

### Cost estimates are not quotations

Prototype intervention costs are planning values. A real installation requires verified specifications, supplier quotations, local rates, installation costs and maintenance planning.

---

## 22. Development roadmap

The following roadmap separates the current software prototype from the larger proposed system.

### Milestone 1: Reliable video analysis

- Test with permitted road videos.
- Add a configurable road-region mask.
- Save selected evidence frames.
- Add labelled test frames and model evaluation.
- Improve error handling for unsupported or damaged videos.

### Milestone 2: Road-user detection and tracking

- Configure the optional YOLOv8n model.
- Validate supported classes on Indian-road footage.
- Add ByteTrack outputs and track evidence.
- Define event-candidate rules.
- Add deduplication across independent audit runs.

### Milestone 3: GPS and road-segment matching

- Add timestamped GPS trace input.
- Match observations to road segments.
- Store GPS accuracy and location uncertainty.
- Avoid assigning false precision to detections.

### Milestone 4: Better geospatial screening

- Prepare road geometry using OSMnx where useful.
- Store reproducible GeoJSON inputs.
- Improve curve smoothing and geometry-quality checks.
- Compare candidate curves with surveyed or manually reviewed geometry.

### Milestone 5: Risk and engineering validation

- Add measured exposure denominators.
- Improve repeated-event aggregation.
- Test the configurable risk formula.
- Keep evidence confidence separate.
- Link recommendations to verified evidence and relevant standards.
- Improve preliminary BOQ logic only after site measurements and rates are available.

### Milestone 6: Hardware-in-the-loop demonstration

- Build a USB-powered ESP32 bench prototype.
- Add an LED, buzzer and manual button.
- Implement a deterministic warning-node state machine.
- Connect the software to the ESP32 using a serial bridge.
- Label simulated sensor inputs clearly.
- Add a suitable radar module only after selecting and understanding its measurement capabilities.

### Milestone 7: Reproducibility and field readiness

- Test the project on a clean computer.
- Keep sample data and licences documented.
- Run automated tests.
- Add authentication and access control.
- Define data retention and privacy processes.
- Obtain required permissions.
- Conduct controlled field tests before making impact claims.

---

## 23. Expected impact and evaluation

CIVIQ GUARD aims to help authorities identify locations that deserve attention before serious crashes occur.

The project should be evaluated using measurable indicators rather than unsupported claims.

| Area | Possible evaluation |
| --- | --- |
| Object detection | Precision, recall and F1-score on manually labelled frames. |
| Tracking | Track identity consistency and ID switches. |
| Processing | Frames processed per second and processing time. |
| Visibility | Comparison of image indicators against manually labelled test conditions. |
| Curve screening | Comparison of candidate curves with reviewed geometry. |
| Risk scoring | Correct event deduplication, ranking and missing-data handling. |
| Hardware | Correct warning response, false-trigger rate and sensor-failure behaviour. |
| Road intervention | Before-and-after speed distribution and applicable speed-limit exceedance, where measured. |
| Operations | Node uptime, event delivery and intervention completion time. |

A genuine pilot should compare equivalent observation periods and account for changes in traffic volume and road conditions.

The long-term pilot concept is one limited rural highway corridor, subject to permissions and field validation. A proposed corridor or pilot is not evidence that a deployment partner has already agreed.

---

## 24. Project status

CIVIQ GUARD is an evolving proof of concept.

The current repository provides a local dashboard, backend API, SQLite storage, video upload, OpenCV visibility measurements, GeoJSON curve screening, risk calculation, intervention records, incident review records and automated tests.

Optional road-user detection requires separate model configuration. GPS synchronisation, repeated independent audit-run aggregation, ESP32 hardware, calibrated radar and external government integrations remain future development work.

The project is being built around one clear principle:

> **Do not simply show that a road might be dangerous. Show the evidence, explain why it deserves attention, recommend an appropriate action, and measure what changes afterwards.**

**CIVIQ GUARD**

**Scan Wide. Deploy Narrow. Make Every Road Safer.**
