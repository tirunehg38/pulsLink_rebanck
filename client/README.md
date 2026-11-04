# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.



plan to implement 

System Architecture Overview
  │ Diagram exceeds terminal width (570 > 153 cols)
  │ Displayed as code block. Widen terminal to view inline.

    flowchart TB
        subgraph UI ["User Experience & Workspaces"]
            HospView["Hospital Dispatcher Command Center"]
            DonorView["Donor Mobile-First Portal"]
            AdminView["Regional Blood Network Admin Portal"]
        end
    
        subgraph State ["Global State & Event Bus"]
            AuthCtx["Auth & RBAC Context (Supabase Auth)"]
            SocketEngine["Real-Time Socket.io Event Bus"]
            SoundFX["Emergency Audio Engine (Web Audio API)"]
            GeoEngine["Geolocation & PostGIS Sync Engine"]
        end

        subgraph Core ["Network & Cache Layer"]
            ApiClient["Authenticated REST Client (Bearer JWT)"]
            SocketClient["Socket.io Client (Room multiplexing)"]
            MapEngine["Leaflet / React-Leaflet GIS Engine"]
        end

        subgraph Backend ["PulseLink Server (Port 5000)"]
            ExpressApi["Express REST APIs (/api/*)"]
            SocketServer["Socket.io Server (alert:*, stock:*)"]
            SupabaseDb["Supabase PostGIS & Auth"]
        end

        UI --> State
        State --> Core
        Core <--> Backend
  ──────
  ### Design System & UX Standards (Emergency Response Interface)
  In critical blood dispatch systems, latency is measured in seconds. The UI must provide instant cognitive clarity, high contrast, and tactile
  feedback:
  1. Color Palette & Visual Tokens (Tailwind CSS v4):
      • Emergency Primary (Crimson/Blood): #E11D48 (rose-600) — Active critical alerts, O- shortages.
      • Caution/Pending (Amber): #D97706 (amber-600) — Matching alerts, cooldown active.
      • Operational (Emerald): #059669 (emerald-600) — Adequate stock, donor available, verified hospitals.
      • Interface Canvas (Dark/Light Medical Grade): Slate 900 (#0F172A) for dispatch control rooms; Crisp White/Slate 50 for clinical lighting.
  2. Sound & Haptics (Emergency Telemetry):
      • Sound chimes via Web Audio API on alert:created (for dispatchers) and incoming push banner (for donors).
      • Web Vibration API for mobile donors upon emergency dispatch.
  3. Accessibility & Responsive Breakpoints:
      • Mobile Viewport (360px - 768px): Optimized for donors en-route (large tap targets, 1-click acceptance with slider).
      • Desktop Control Center (1280px+): High-density split-pane for dispatchers (Map on left, live telemetry feed and inventory matrix on right).
  ──────
  ### Frontend Project Directory Structure
    client/src/
    ├── assets/                  # Icons, custom SVG markers, emergency audio chimes
    ├── components/
    │   ├── common/              # Navbar, Badge, Modal, ConfirmDialog, LoadingSpinner
    │   ├── map/                 # Leaflet custom markers, radar pulse circles, hospital pins
    │   │   ├── PulseMap.jsx
    │   │   ├── HospitalMarker.jsx
    │   │   ├── DonorMarker.jsx
    │   │   └── AlertEpicenter.jsx
    │   ├── hospital/            # Hospital Staff Command Center components
    │   │   ├── CreateAlertModal.jsx
    │   │   ├── ActiveDispatchesFeed.jsx
    │   │   ├── BloodInventoryMatrix.jsx
    │   │   └── ClinicalVerifyModal.jsx
    │   ├── donor/               # Donor Portal components
    │   │   ├── EmergencyBanner.jsx
    │   │   ├── CooldownRing.jsx
    │   │   ├── AvailabilityToggle.jsx
    │   │   └── DonationHistoryTable.jsx
    │   └── admin/               # Admin Management components
    │       ├── HospitalDirectoryManager.jsx
    │       └── StaffAssignmentTable.jsx
    ├── context/
    │   ├── AuthContext.jsx      # Supabase Auth session + /api/profiles/me sync
    │   └── SocketContext.jsx    # Socket.io connection, room join/leave, global event hooks
    ├── hooks/
    │   ├── useAlerts.js         # Fetch, filter, and real-time update alerts
    │   ├── useInventory.js      # Fetch and live-update hospital blood stock
    │   ├── useGeolocation.js    # Browser GPS tracking + PostGIS coordinate sync
    │   └── useAudioAlert.js     # Web Audio API emergency alert synth
    ├── lib/
    │   ├── api.js               # Authenticated API fetch wrapper with token injection
    │   ├── socket.js            # Socket.io singleton client
    │   ├── supabase.js          # Supabase client singleton
    │   └── bloodMatrix.js       # Client-side compatibility matrix & color utilities
    ├── views/
    │   ├── AuthView.jsx         # Sign in, Sign up, and Donor Onboarding
    │   ├── HospitalDashboard.jsx# Command center for hospital dispatchers
    │   ├── DonorDashboard.jsx   # Mobile-first donor interface
    │   └── AdminDashboard.jsx   # Platform administration
    ├── App.jsx                  # Root router & role-based gatekeeper
    ├── index.css                # Tailwind v4 directives & Leaflet styling
    └── main.jsx
  ──────
  ### Detailed Implementation Phases

  #### Phase 1: Core Foundation & Infrastructure

  • 1.1 Authenticated API Layer (api.js):
      • Interceptor that extracts supabase.auth.getSession() and injects Authorization: Bearer <token>.
      • Standardized error handler translating HTTP 401, 403, 404, 409, and network timeouts into readable alerts.
  • 1.2 Real-time Socket Engine (SocketContext.jsx):
      • Connects to http://localhost:5000 with auto-reconnection and exponential backoff.
      • Auto-joins rooms based on active role: join:hospital for staff, join:donor for donors.
      • Exposes custom hooks: useOnAlertCreated, useOnAlertAccepted, useOnStockUpdated.
  • 1.3 Role-Based Authentication Context (AuthContext.jsx):
      • Listens to Supabase onAuthStateChange.
      • Fetches complete profile via GET /api/profiles/me and normalizes role (donor, hospital_staff, admin).
      • Guards routes so staff never access donor views and donors never access dispatch tools.

  ──────
  #### Phase 2: Interactive Leaflet GIS Engine

  • 2.1 Custom Visual Markers:
      • Hospital Pins: Distinct SVG pins displaying verification badges and immediate blood stock availability (Green: stocked, Amber: low, Red:
      depleted).
      • Alert Epicenter: Pulsing animated SVG radar circle indicating urgency (critical = fast red pulse, medium = steady amber).
      • Donor Geolocation: Current browser GPS coordinate pin with an accuracy circle.
  • 2.2 Proximity & Distance Calculations:
      • PostGIS spatial querying via GET /api/hospitals?lat=...&lng=...&radius=15000.
      • Visual 15 km dispatch boundary radius centered around the requesting hospital.

  ──────
  #### Phase 3: Hospital Staff Command Center

  • 3.1 Emergency Dispatch Creation Wizard:
      • Input for Blood Type, Units Needed, Urgency level, and clinical notes.
      • Instant Tier 1 Simulation: Before submitting, queries check_inter_hospital_stock to see if nearby facilities have compatible reserves for
      immediate transfer.
  • 3.2 Live Active Dispatches Radar:
      • Cards showing real-time dispatch progress:
          • Matching stage: Animated spinner showing how many SMS/app alerts were dispatched.
          • Acceptance stage: Shows donor name, response source (web or sms), and dynamic countdown timer for donor ETA.
      • One-click Cancel Alert button triggering PATCH /api/alerts/:id/cancel and auto-cancelling queued SMS.
  • 3.3 Blood Bank Inventory Matrix:
      • High-visibility 8-card grid (A+, A-, B+, B-, AB+, AB-, O+, O-).
      • Inline quick stepper (+1, -1) and batch edit mode with unsaved change detection.
      • Real-time sync: when any staff member updates stock, all connected dashboards update instantly via stock:updated.
  • 3.4 Clinical Donation Verification:
      • Modal triggered when an accepted donor arrives at the facility.
      • Confirm Donation: Calls POST /api/alerts/:id/confirm-donation (marks donation fulfilled, increments blood stock, resets availability to
      cooldown).
      • Report No-Show: Calls POST /api/alerts/:id/no-show (reopens the dispatch for secondary donors).

  ──────
  #### Phase 4: Donor Mobile-First Portal

  • 4.1 Real-Time Emergency Acceptance Banner:
      • Pops up immediately on mobile handsets when a matching dispatch occurs.
      • Displays: Hospital Name, Distance in km, Urgency level, Blood Group requested.
      • Fast Slider/Input for ETA minutes (10 min, 20 min, 30 min, 45 min).
      • Big tactile Accept & Navigate button (POST /api/alerts/:id/accept).
  • 4.2 90-Day Cooldown Circular Progress Ring:
      • SVG circular gauge calculating daysRemaining = max(0, 90 - elapsedDays).
      • Clean badge: "Eligible to Donate" (Green) vs "In Recovery: X Days Left" (Amber).
  • 4.3 Availability & GPS Heartbeat:
      • Instant switch toggling PATCH /api/donors/me/availability.
      • Geolocation sync button to update location coordinates via PATCH /api/donors/me/location.
  • 4.4 Donation History & Impact Metrics:
      • Total units donated, estimated lives saved, and timeline of past accepted dispatches.

  ──────
  #### Phase 5: Regional Admin & Network Directory Portal

  • 5.1 Hospital Directory Management:
      • Add new hospitals with interactive map coordinate picker (POST /api/hospitals).
      • Verification switch (PATCH /api/hospitals/:id/verify) to approve new medical centers.
  • 5.2 Staff Assignment Controller:
      • Search profiles by phone or name and assign them to specific hospitals (POST /api/admin/staff).
      • Revoke staff assignments (DELETE /api/admin/staff/:userId).

  ──────
  #### Phase 6: Production Hardening, Audio Alerts & Performance

  • 6.1 Audio Notification Engine:
      • Synthesizes audio alert chimes using the Web Audio API (avoids broken external MP3 dependencies).
      • Plays distinct high-priority sequence for critical alerts.
  • 6.2 Optimistic UI & Reconnection Handling:
      • Offline banner when WebSocket disconnects with auto-reconnect spinner.
      • Optimistic stock updates with rollback on network failure.

  ──────
  ### Execution Order & Implementation Schedule

   Step                               │ Milestone                          │ Key Deliverables
  ────────────────────────────────────┼────────────────────────────────────┼───────────────────────────────────────────────────────────────────────────
   Step 1                             │ Core Foundation                    │ api.js, socket.js, AuthContext.jsx, SocketContext.jsx
   Step 2                             │ Design System & Shell              │ Emergency Navbar, Status badges, Login/Register with Blood Group selector
   Step 3                             │ Interactive Map (Leaflet)          │ Custom SVG pins, 15 km radar boundary, geolocation tracking
   Step 4                             │ Hospital Command Center            │ Create Alert modal, Live dispatches feed, 8-blood-type inventory matrix
   Step 5                             │ Donor Portal                       │ Emergency banner, ETA accept, 90-day cooldown ring, availability toggle
   Step 6                             │ Clinical Verification & Admin      │ Confirm donation modal, No-show handler, Staff assignment manager
   Step 7                             │ Audio & Polish                     │ Web Audio API chimes, responsive mobile polish, build & lint verification
  ──────
  ### Ready to Begin?

  We can begin with Step 1 & Step 2: building the core API and Socket.io clients, global Auth & Socket contexts, and the foundational layout/navbar.
