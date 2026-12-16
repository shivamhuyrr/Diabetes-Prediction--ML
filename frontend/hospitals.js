// Sharna Healthcare — Standalone Nearby Hospitals Page Logic

(function () {
    const Storage = window.SharnaStorage;
    const Api = window.SharnaApi;
    const LocationSvc = window.SharnaLocation;

    let currentCoords = null;
    let allHospitals = [];

    function refreshIcons() {
        if (window.lucide) {
            try { window.lucide.createIcons(); } catch {}
        }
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

        const slowNotice = setTimeout(() => {
            if (countPill.textContent === "Loading...") {
                statusText.textContent = `Waking server & searching within ${radiusKm} km of ${label}...`;
            }
        }, 4000);

        try {
            const data = await Api.postJson("/nearby-hospitals", { lat, lon, radius_km: radiusKm }, 55000);
            allHospitals = data.hospitals || [];
            statusText.textContent = `Showing facilities within ${radiusKm} km of ${label}`;
            renderHospitals();
            LocationSvc.renderMap("hospitals-map", { lat, lon, label }, allHospitals);
        } catch (err) {
            showError(err.message || "Could not load nearby hospitals. Please try again.");
            countPill.textContent = "0 found";
        } finally {
            clearTimeout(slowNotice);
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
                <div class="col-span-full bg-white dark:bg-[#111c2b] rounded-2xl border border-[#dce9eb] dark:border-[#22354a] p-8 text-center text-sm text-[#475569] dark:text-[#94a3b8]">
                    No facilities matched this filter. Try increasing the radius up to <strong>100 km</strong> or selecting <strong>All Facilities</strong>.
                </div>`;
            return;
        }

        filtered.forEach(h => {
            const card = document.createElement("div");
            card.className = "bg-white dark:bg-[#111c2b] rounded-2xl border border-[#dce9eb] dark:border-[#22354a] shadow-sm hover:shadow-md transition p-5 flex flex-col justify-between gap-4 animate-fade-up";
            card.innerHTML = `
                <div class="space-y-3">
                    <div class="flex items-start justify-between gap-2">
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/60 text-[#0d9488] dark:text-[#5eead4] border border-teal-200 dark:border-teal-800">
                            ${Storage.escapeHtml(h.type)}
                        </span>
                        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#eef6f7] dark:bg-[#172638] text-[#0f172a] dark:text-slate-200 tabular-nums">
                            ${Storage.escapeHtml(String(h.distance_km))} km away
                        </span>
                    </div>

                    <h3 class="text-base font-extrabold text-[#0f172a] dark:text-white leading-snug">${Storage.escapeHtml(h.name)}</h3>

                    <div class="space-y-2 text-xs text-[#475569] dark:text-[#94a3b8]">
                        <div class="flex items-start gap-2">
                            <i data-lucide="map-pin" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0d9488]"></i>
                            <span>${Storage.escapeHtml(h.address)}</span>
                        </div>
                        <div class="flex items-start gap-2">
                            <i data-lucide="clock" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0d9488]"></i>
                            <span><strong>Timings:</strong> ${Storage.escapeHtml(h.timings)}</span>
                        </div>
                        <div class="flex items-start gap-2">
                            <i data-lucide="user-round" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0d9488]"></i>
                            <span><strong>Doctors / Dept:</strong> ${Storage.escapeHtml(h.doctor_info)} (${Storage.escapeHtml(h.speciality)})</span>
                        </div>
                        ${h.phone && h.phone !== "Not listed" ? `
                        <div class="flex items-start gap-2">
                            <i data-lucide="phone" class="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#0d9488]"></i>
                            <a href="tel:${Storage.escapeHtml(h.phone)}" class="font-semibold text-[#0d9488] dark:text-[#5eead4] hover:underline">${Storage.escapeHtml(h.phone)}</a>
                        </div>` : ""}
                    </div>
                </div>

                <a href="${Storage.escapeHtml(h.maps_url)}" target="_blank" rel="noopener noreferrer"
                    class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0f172a] hover:opacity-95 text-white text-xs font-semibold transition">
                    <i data-lucide="navigation" class="w-3.5 h-3.5"></i>
                    <span>Get Directions</span>
                </a>
            `;
            grid.appendChild(card);
        });
        refreshIcons();
    }

    function toggleSidebar(open) {
        const sb = document.getElementById("hosp-sidebar");
        const bd = document.getElementById("hosp-sidebar-backdrop");
        if (!sb || !bd) return;
        sb.classList.toggle("-translate-x-full", !open);
        bd.classList.toggle("hidden", !open);
    }

    document.addEventListener("DOMContentLoaded", () => {
        Storage.initTheme();
        refreshIcons();

        document.getElementById("hosp-mobile-menu")?.addEventListener("click", () => toggleSidebar(true));
        document.getElementById("hosp-sidebar-close")?.addEventListener("click", () => toggleSidebar(false));
        document.getElementById("hosp-sidebar-backdrop")?.addEventListener("click", () => toggleSidebar(false));

        document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
            Storage.applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark");
        });

        document.getElementById("use-gps-btn")?.addEventListener("click", async () => {
            hideError();
            const btn = document.getElementById("use-gps-btn");
            const original = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = `<span>Detecting Location...</span>`;

            try {
                const loc = await LocationSvc.detectLocation();
                if (loc.method === "ip") {
                    Storage.showToast(
                        loc.reason === "denied"
                            ? "GPS blocked in browser — using approximate IP city. Allow location in address bar for exact GPS."
                            : "GPS unavailable — using approximate IP city location",
                        "info"
                    );
                } else {
                    LocationSvc.resolvePlaceName(loc.lat, loc.lon).then(place => {
                        if (!place) return;
                        const rk = document.getElementById("radius-select")?.value || 25;
                        const st = document.getElementById("location-status-text");
                        if (st && st.textContent.includes(String(loc.lat))) {
                            st.textContent = `Showing facilities within ${rk} km of ${place} (Live GPS)`;
                        }
                    });
                }
                await fetchNearbyHospitals(loc.lat, loc.lon, loc.label);
            } catch (err) {
                showError(err.message || "Could not detect location. Please enter your city or pincode manually.");
            } finally {
                btn.disabled = false;
                btn.innerHTML = original;
                refreshIcons();
            }
        });

        document.getElementById("manual-location-form")?.addEventListener("submit", async (e) => {
            e.preventDefault();
            hideError();
            const query = document.getElementById("manual-location-input").value.trim();
            if (!query) return;

            try {
                const data = await Api.postJson("/geocode", { query });
                fetchNearbyHospitals(data.lat, data.lon, data.display_name.split(",")[0]);
            } catch (err) {
                showError(err.message || "Could not locate that city or pincode.");
            }
        });

        document.getElementById("radius-select")?.addEventListener("change", () => {
            if (currentCoords) fetchNearbyHospitals(currentCoords.lat, currentCoords.lon, currentCoords.label);
        });
        document.getElementById("facility-filter")?.addEventListener("change", renderHospitals);
    });
})();
