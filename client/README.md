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










google map integration 


Here is a complete explanation of how Real Google Maps and a Production-Grade Notification Center work and how to integrate them into PulseLink.
  ──────
  ## 1. How Real Google Maps Integrates (Replacing or Enhancing Leaflet)

  In a production application, Google Maps provides high-precision road networks, live traffic layers, and real driving route calculations (via the
  Google Directions API).
  │ Diagram exceeds terminal width (219 > 153 cols)
  │ Displayed as code block. Widen terminal to view inline.

    flowchart LR
        APIKey[VITE_GOOGLE_MAPS_API_KEY] --> Loader[Google Maps JS Loader / API Provider]
        Loader --> MapView[Google Map Canvas with Dark Mode JSON Style]
        MapView --> AdvMarkers[AdvancedMarkerElement: Hospital Pulse & Cyan Car]
        MapView --> Directions[DirectionsService: Real Bahir Dar Road Routing]
        Directions --> Polyline[Cyan Neon Polyline with Live Traffic]
  ### Step 1: Install Modern Google Maps SDK

  Google now officially maintains @vis.gl/react-google-maps (built specifically for modern React 18/19):

    npm install @vis.gl/react-google-maps --prefix client

  ### Step 2: Dark Mode Theme Styling (Matching PulseLink Canvas #090D16)
  Google Maps supports custom styling JSON to turn the default beige/green map into our dark nautical theme:

    // client/src/components/map/googleMapDarkTheme.js
    export const DARK_MAP_STYLE = [
      { elementType: "geometry", stylers: [{ color: "#090D16" }] },
      { elementType: "labels.text.stroke", stylers: [{ color: "#090D16" }] },
      { elementType: "labels.text.fill", stylers: [{ color: "#9CA3AF" }] },
      {
        featureType: "water",
        elementType: "geometry",
        stylers: [{ color: "#06101E" }] // Lake Tana
      },
      {
        featureType: "road",
        elementType: "geometry",
        stylers: [{ color: "#182233" }]
      },
      {
        featureType: "road",
        elementType: "geometry.stroke",
        stylers: [{ color: "#1F2937" }]
      },
      {
        featureType: "road.highway",
        elementType: "geometry",
        stylers: [{ color: "#1E293B" }]
      }
    ];
  ### Step 3: Real Driving Route & Directions Engine
  Instead of drawing approximate straight waypoints, Google's DirectionsService computes the actual Bahir Dar road path and driving duration:
    // Computes real driving directions from Felege Hiwot to Donor PL-0248
    const directionsService = new google.maps.DirectionsService();

    directionsService.route(
      {
        origin: { lat: 11.5942, lng: 37.3914 }, // Felege Hiwot Hospital
        destination: { lat: 11.5720, lng: 37.4100 }, // Donor PL-0248
        travelMode: google.maps.TravelMode.DRIVING,
        drivingOptions: {
          departureTime: new Date(),
          trafficModel: 'bestguess'
        }
      },
      (result, status) => {
        if (status === google.maps.DirectionsStatus.OK) {
          setDirections(result);
          setRealEta(result.routes[0].legs[0].duration.text); // e.g. "9 mins"
          setRealDistance(result.routes[0].legs[0].distance.text); // e.g. "3.8 km"
        }
      }
    );

  ### Step 4: Custom Animated HTML/DOM Markers (AdvancedMarkerElement)

  Google Maps now allows rendering custom React DOM elements directly as map markers:

    import { AdvancedMarker } from '@vis.gl/react-google-maps';
    
    {/* Felege Hiwot Radar Pulse */}
    <AdvancedMarker position={{ lat: 11.5942, lng: 37.3914 }}>
      <div className="relative flex items-center justify-center">
        <div className="absolute w-12 h-12 rounded-full bg-red-600/30 animate-ping" />
        <div className="w-8 h-8 rounded-full bg-[#DC2626] flex items-center justify-center text-white shadow-lg">
          +
        </div>
      </div>
    </AdvancedMarker>
  ──────
  ## 2. How the Top Notification System Works in a Real Site
  In a real production system, notifications are not static red dots or simple toasts. They are a persistent, real-time event pipeline:
        ┌────────────────┐        ┌──────────────────────────────────┐    ┌───────────────────┐┌────────────────┐┌─────────────────┐
        │ Express Server │        │ PostgreSQL (notifications table) │    │ Socket.io Gateway ││ Browser Client ││ Web Audio Chime │
        └────────────────┘        └──────────────────────────────────┘    └───────────────────┘└────────────────┘└─────────────────┘
                 │                                  │                               │                   │                 │
                 │1. Store notification (user_id, ho►pital_id, title, unread=true)  │                   │                 │
                 │                                  │                               │                   │                 │
                 │───2. io.to('hospital:2222').emit('notification:new', payload)────►                   │                 │
                 │                                  │                               │                   │                 │
                 │                                  │                               │3. Telemetry event ►eceived          │
                 │                                  │                               │                   │                 │
                 │                                  │                               │                   │ 4. Increments bell badge cou
                 │                                  │                               │                   │◄─┘              │
                 │                                  │                               │                   │                 │
                 │                                  │                               │                   │5. Plays priority►chime
                 │                                  │                               │                   │                 │
                 │                                  │                               │                   │ 6. Triggers Web Notification
                 │                                  │                               │                   │◄─┘              │
                 │                                  │                               │                   │                 │
                 │                                  │                               │                   │ 7. Opens Notification Tray w
                 │                                  │                               │                   │◄─┘              │
                 │                                  │                               │                   │                 │
                 ◄────────────────────────8. PATCH /api/notifications/:id/read──────────────────────────│                 │
                 │                                  │                               │                   │                 │
  ### 1. Database Schema (notifications table)
    create table public.notifications (
      id uuid primary key default gen_random_uuid(),
      user_id uuid references public.profiles(id),
      hospital_id uuid references public.hospitals(id),
      type text check (type in ('emergency_alert', 'donor_accepted', 'stock_critical', 'donation_verified')),
      title text not null,
      message text not null,
      link text,                -- e.g., '/alerts/DSP-1024'
      read boolean default false,
      created_at timestamptz default now()
    );

    create index idx_notifications_unread on public.notifications(user_id, read) where not read;
  ### 2. Backend Event Trigger
  Whenever a critical event occurs in dispatchController.js:
    // After creating an emergency alert:
    await db.from('notifications').insert({
      hospital_id: hospitalId,
      type: 'emergency_alert',
      title: 'Critical Blood Request Created',
      message: `B- Negative (${unitsNeeded} units) dispatched for Trauma Ward 2.`,
      link: `/alerts/${alert.id}`
    });

    // Broadcast over socket:
    io.to(`hospital:${hospitalId}`).emit('notification:new', {
      id: notification.id,
      title: 'Critical Blood Request Created',
      message: `B- Negative (${unitsNeeded} units) dispatched for Trauma Ward 2.`,
      type: 'emergency_alert',
      createdAt: new Date().toISOString()
    });

  ### 3. Frontend Real-Time Hook (useNotifications.js)

    export function useNotifications() {
      const [notifications, setNotifications] = useState([]);
      const unreadCount = notifications.filter(n => !n.read).length;

      useEffect(() => {
        // 1. Fetch persistent history on mount
        api.get('/api/notifications').then(data => setNotifications(data));

        // 2. Listen for real-time socket events
        const socket = getSocket();
        socket.on('notification:new', (newNotif) => {
          setNotifications(prev => [newNotif, ...prev]);
          
          // 3. Play sound & trigger desktop notification
          playEmergencyChime();
          if (Notification.permission === 'granted') {
            new Notification(newNotif.title, { body: newNotif.message, icon: '/favicon.svg' });
          }
        });
      }, []);

      const markAsRead = async (id) => {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
        await api.patch(`/api/notifications/${id}/read`);
      };

      return { notifications, unreadCount, markAsRead };
    }

  ### 4. Interactive Bell Dropdown Component (NotificationCenter.jsx)

  When clicking the bell in Navbar.jsx, instead of just a static button, a floating panel opens showing:

  • Unread Counter Badge: Glowing red pill with the real number of active notifications.
  • Notification List:
      • 🔴 Critical Request: "Urgent O- needed at Felege Hiwot Hospital" (2 min ago)
      • 🔵 Donor En Route: "PL-0248 accepted dispatch (ETA 9 min)" (5 min ago)
      • 🟢 Reserves Updated: "1 unit of B- verified and credited to Trauma Ward 2" (12 min ago)
  • Actions: "Mark all as read" and click-to-view which immediately switches to the relevant tab or opens the alert.
  • Native Desktop Push: Requests Notification.requestPermission() so dispatchers receive alerts even when working in another tab or application.
  ──────
  ### Implementation Next Steps

  1. For Google Maps: Would you like to provide a Google Maps API Key in client/.env.local to enable the Google Maps engine, or should we keep our dark
  Leaflet engine and add the live route tracking simulation first?
  2. For Notifications: We can build the real NotificationCenter.jsx dropdown directly into the navbar with sound chimes, desktop push permissions, and
  live socket sync right now.
