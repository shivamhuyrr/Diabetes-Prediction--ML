// Sharna Healthcare — Smart Dual-Pass GPS + Multi-Provider IP Fallback & Map

window.SharnaLocation = (function () {
    const maps = {};

    async function getPermissionState() {
        if (!navigator.permissions || !navigator.permissions.query) return "prompt";
        try {
            const res = await navigator.permissions.query({ name: "geolocation" });
            return res.state || "prompt";
        } catch {
            return "prompt";
        }
    }

    function requestPosition(options) {
        return new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, options);
        });
    }

    async function resolvePlaceName(lat, lon) {
        try {
            const res = await window.SharnaApi.postJson("/reverse-geocode", { lat, lon }, 15000);
            if (res && res.label) return res.label;
        } catch {}
        return null;
    }

    async function detectViaIp(reason) {
        const clientProviders = [
            {
                url: "https://get.geojs.io/v1/ip/geo.json",
                parse: d => d && d.latitude && d.longitude
                    ? { lat: Number(d.latitude), lon: Number(d.longitude), city: [d.city, d.region].filter(Boolean).join(", ") }
                    : null
            },
            {
                url: "https://ipwho.is/",
                parse: d => d && d.success && d.latitude !== undefined && d.longitude !== undefined
                    ? { lat: Number(d.latitude), lon: Number(d.longitude), city: [d.city, d.region].filter(Boolean).join(", ") }
                    : null
            }
        ];

        for (const p of clientProviders) {
            try {
                const res = await fetch(p.url);
                if (!res.ok) continue;
                const parsed = p.parse(await res.json());
                if (parsed) {
                    return {
                        lat: parsed.lat,
                        lon: parsed.lon,
                        label: `${parsed.city || "Current Area"} (Approx. IP)`,
                        method: "ip",
                        reason
                    };
                }
            } catch {}
        }

        const backendIp = await window.SharnaApi.getJson("/ip-location", 45000);
        return {
            lat: backendIp.lat,
            lon: backendIp.lon,
            label: `${backendIp.label} (Approx. IP)`,
            method: "ip",
            reason
        };
    }

    async function detectLocation() {
        if (!navigator.geolocation) {
            return await detectViaIp("unsupported");
        }

        const permState = await getPermissionState();
        if (permState === "denied") {
            return await detectViaIp("denied");
        }

        // Pass 1: High-accuracy GPS (mobile/modern laptops)
        try {
            const pos = await requestPosition({ enableHighAccuracy: true, timeout: 7000, maximumAge: 0 });
            const lat = Number(pos.coords.latitude.toFixed(5));
            const lon = Number(pos.coords.longitude.toFixed(5));
            const acc = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
            return {
                lat,
                lon,
                accuracy: acc,
                label: `GPS (${lat}, ${lon})${acc ? ` ±${acc}m` : ""}`,
                method: "gps"
            };
        } catch (err1) {
            if (err1 && err1.code === 1) {
                return await detectViaIp("denied");
            }
        }

        // Pass 2: Fast network/Wi-Fi geolocation
        try {
            const pos = await requestPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
            const lat = Number(pos.coords.latitude.toFixed(5));
            const lon = Number(pos.coords.longitude.toFixed(5));
            const acc = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
            return {
                lat,
                lon,
                accuracy: acc,
                label: `Live Location (${lat}, ${lon})${acc ? ` ±${acc}m` : ""}`,
                method: "gps"
            };
        } catch (err2) {
            const reason = err2 && err2.code === 1 ? "denied" : "unavailable";
            return await detectViaIp(reason);
        }
    }

    function renderMap(containerId, center, facilities) {
        const el = document.getElementById(containerId);
        if (!el || typeof L === "undefined") return;

        el.classList.remove("hidden");
        if (maps[containerId]) {
            maps[containerId].remove();
            delete maps[containerId];
        }

        const map = L.map(containerId).setView([center.lat, center.lon], 12);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19
        }).addTo(map);

        const group = [];
        const userMarker = L.circleMarker([center.lat, center.lon], {
            radius: 9,
            color: "#1d4ed8",
            fillColor: "#3b82f6",
            fillOpacity: 0.9,
            weight: 3
        }).addTo(map).bindPopup(`<strong>Your Location</strong><br>${window.SharnaStorage.escapeHtml(center.label)}`);
        group.push(userMarker);

        (facilities || []).slice(0, 25).forEach(h => {
            const marker = L.circleMarker([h.lat, h.lon], {
                radius: 7,
                color: "#0f766e",
                fillColor: "#14b8a6",
                fillOpacity: 0.9,
                weight: 2
            }).addTo(map);

            marker.bindPopup(`
                <div style="min-width:180px;font-family:Inter,sans-serif;font-size:12px;">
                    <strong>${window.SharnaStorage.escapeHtml(h.name)}</strong><br>
                    <span style="color:#0f766e;font-weight:600;">${h.distance_km} km away</span><br>
                    <span>${window.SharnaStorage.escapeHtml(h.timings)}</span><br>
                    <a href="${window.SharnaStorage.escapeHtml(h.maps_url)}" target="_blank" rel="noopener" style="color:#2563eb;font-weight:600;">Open in Google Maps →</a>
                </div>
            `);
            group.push(marker);
        });

        if (group.length > 1) {
            map.fitBounds(L.featureGroup(group).getBounds().pad(0.15));
        }
        setTimeout(() => map.invalidateSize(), 150);
        maps[containerId] = map;
    }

    return {
        detectLocation,
        resolvePlaceName,
        renderMap
    };
})();
