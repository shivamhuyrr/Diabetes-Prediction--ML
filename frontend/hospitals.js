// Sharna Healthcare — Nearby Hospitals & Doctors Finder

const STORAGE_KEYS = {
    API_URL: "diacare_api_url",
    THEME: "diacare_theme"
};

let currentCoords = null;
let allHospitals = [];

function getDefaultApiUrl() {
    const cfg = window.DIACARE_CONFIG || {};
    const host = window.location.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1" || window.location.protocol === "file:";
    return isLocal
        ? (cfg.LOCAL_API_URL || "http://127.0.0.1:5000")
        : (cfg.PRODUCTION_API_URL || "https://diabetes-prediction-ml-o4zt.onrender.com");
}

function getApiBaseUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.API_URL);
    return (saved || getDefaultApiUrl()).replace(/\/+$/, "");
}

function applyTheme(theme) {
    const html = document.documentElement;
    const moon = document.getElementById("theme-icon-moon");
    const sun = document.getElementById("theme-icon-sun");
    if (theme === "dark") {
        html.classList.add("dark");
        moon?.classList.add("hidden");
        sun?.classList.remove("hidden");
    } else {
        html.classList.remove("dark");
        moon?.classList.remove("hidden");
        sun?.classList.add("hidden");
    }
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
}

function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function showError(msg) {
    const el = document.getElementById("hospitals-error-banner");
    el.textContent = msg;
    el.classList.remove("hidden");
}

function hideError() {
    document.getElementById("hospitals-error-banner").classList.add("hidden");
}

async function fetchNearbyHospitals(lat, lon, label) {
    hideError();
    currentCoords = { lat, lon, label };
    const radiusKm = parseFloat(document.getElementById("radius-select").value) || 25;
    const statusBar = document.getElementById("location-status-bar");
    const statusText = document.getElementById("location-status-text");
    const countPill = document.getElementById("results-count-pill");
    const grid = document.getElementById("hospitals-grid");

    statusBar.classList.remove("hidden");
    statusText.textContent = `Searching hospitals within ${radiusKm} km of ${label}...`;
    countPill.textContent = "Loading...";
    grid.innerHTML = "";
    document.getElementById("hospitals-empty").classList.add("hidden");

    try {
        const res = await fetch(`${getApiBaseUrl()}/nearby-hospitals`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lat, lon, radius_km: radiusKm })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);

        allHospitals = data.hospitals || [];
        statusText.textContent = `Showing facilities within ${radiusKm} km of ${label}`;
        renderHospitals();
    } catch (err) {
        showError(err.message || "Could not load nearby hospitals. Please try again.");
        countPill.textContent = "0 found";
    }
}

function renderHospitals() {
    const filter = document.getElementById("facility-filter").value;
    const grid = document.getElementById("hospitals-grid");
    const countPill = document.getElementById("results-count-pill");

    const filtered = allHospitals.filter(h => {
        if (filter === "hospital") return h.type.toLowerCase().includes("hospital");
        if (filter === "clinic") return h.type.toLowerCase().includes("clinic") || h.type.toLowerCase().includes("doctor");
        if (filter === "emergency") return h.emergency || (h.timings || "").includes("24/7");
        return true;
    });

    countPill.textContent = `${filtered.length} found`;
    grid.innerHTML = "";

    if (!filtered.length) {
        grid.innerHTML = `
            <div class="col-span-full bg-white dark:bg-[#101b27] rounded-2xl border border-[#dce9eb] dark:border-[#1f3347] p-8 text-center text-sm text-[#475467] dark:text-[#b7c9d4]">
                No facilities matched this filter. Try increasing the radius up to <strong>100 km</strong> or selecting <strong>All Facilities</strong>.
            </div>`;
        return;
    }

    filtered.forEach(h => {
        const card = document.createElement("div");
        card.className = "bg-white dark:bg-[#101b27] rounded-2xl border border-[#dce9eb] dark:border-[#1f3347] shadow-sm p-5 flex flex-col justify-between gap-4 animate-fade-up";
        card.innerHTML = `
            <div class="space-y-3">
                <div class="flex items-start justify-between gap-2">
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] border border-[#cde6e9] dark:border-[#1e4d55]">
                        ${escapeHtml(h.type)}
                    </span>
                    <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#edf5f6] dark:bg-[#162434] text-[#1b2a4a] dark:text-slate-200 tabular-nums">
                        ${escapeHtml(String(h.distance_km))} km away
                    </span>
                </div>

                <h3 class="text-base font-extrabold text-[#101828] dark:text-white leading-snug">${escapeHtml(h.name)}</h3>

                <div class="space-y-2 text-xs text-[#475467] dark:text-[#b7c9d4]">
                    <div class="flex items-start gap-2">
                        <i data-lucide="map-pin" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                        <span>${escapeHtml(h.address)}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <i data-lucide="clock" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                        <span><strong>Timings:</strong> ${escapeHtml(h.timings)}</span>
                    </div>
                    <div class="flex items-start gap-2">
                        <i data-lucide="user-round" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                        <span><strong>Doctors / Care:</strong> ${escapeHtml(h.doctor_info)} (${escapeHtml(h.speciality)})</span>
                    </div>
                    ${h.phone && h.phone !== "Not listed" ? `
                    <div class="flex items-start gap-2">
                        <i data-lucide="phone" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0e7c86]"></i>
                        <span>${escapeHtml(h.phone)}</span>
                    </div>` : ""}
                </div>
            </div>

            <a href="${escapeHtml(h.maps_url)}" target="_blank" rel="noopener noreferrer"
                class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1b2a4a] hover:opacity-95 text-white text-xs font-semibold transition">
                <i data-lucide="navigation" class="w-3.5 h-3.5"></i>
                <span>Get Directions</span>
            </a>
        `;
        grid.appendChild(card);
    });
    if (window.lucide) lucide.createIcons();
}

document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    if (window.lucide) lucide.createIcons();

    document.getElementById("theme-toggle-btn").addEventListener("click", () => {
        applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
    });

    // GPS Button
    document.getElementById("use-gps-btn").addEventListener("click", () => {
        hideError();
        if (!navigator.geolocation) {
            showError("Geolocation is not supported by your browser. Please search your city or pincode manually.");
            return;
        }
        const btn = document.getElementById("use-gps-btn");
        btn.disabled = true;
        btn.innerHTML = `<span>Locating GPS...</span>`;

        navigator.geolocation.getCurrentPosition(
            (pos) => {
                btn.disabled = false;
                btn.innerHTML = `<i data-lucide="crosshair" class="w-4 h-4"></i><span>Use Live GPS Location</span>`;
                if (window.lucide) lucide.createIcons();
                const lat = Number(pos.coords.latitude.toFixed(5));
                const lon = Number(pos.coords.longitude.toFixed(5));
                fetchNearbyHospitals(lat, lon, `GPS (${lat}, ${lon})`);
            },
            (err) => {
                btn.disabled = false;
                btn.innerHTML = `<i data-lucide="crosshair" class="w-4 h-4"></i><span>Use Live GPS Location</span>`;
                if (window.lucide) lucide.createIcons();
                showError(`GPS access denied or unavailable (${err.message}). Please enter your city or pincode manually.`);
            },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    });

    // Manual Location Search
    document.getElementById("manual-location-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        hideError();
        const query = document.getElementById("manual-location-input").value.trim();
        if (!query) return;

        try {
            const res = await fetch(`${getApiBaseUrl()}/geocode`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || "Location not found");
            fetchNearbyHospitals(data.lat, data.lon, data.display_name.split(",")[0]);
        } catch (err) {
            showError(err.message || "Could not locate that city or pincode.");
        }
    });

    document.getElementById("radius-select").addEventListener("change", () => {
        if (currentCoords) fetchNearbyHospitals(currentCoords.lat, currentCoords.lon, currentCoords.label);
    });
    document.getElementById("facility-filter").addEventListener("change", renderHospitals);
});
