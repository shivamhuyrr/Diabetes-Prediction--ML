// Sharna Healthcare — Smart GPS + Reverse Geocode + Multi-Provider IP Fallback & Map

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
        // Race backend /reverse-geocode with direct Nominatim reverse lookup
        try {
            const res = await window.SharnaApi.postJson("/reverse-geocode", { lat, lon }, 8000);
            if (res && res.label) return res.label;
        } catch {}
        try {
            const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2`);
            if (r.ok) {
                const d = await r.json();
                const a = d.address || {};
                const parts = [
                    a.suburb || a.neighbourhood || a.road,
                    a.city || a.town || a.village || a.state_district,
                    a.state
                ].filter(Boolean);
                if (parts.length) return parts.join(", ");
            }
        } catch {}
        return null;
    }

    async function detectViaIp(reason, detailMsg) {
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
                        reason,
                        detail: detailMsg || ""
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
            reason,
            detail: detailMsg || ""
        };
    }

    async function detectLocation() {
        if (!navigator.geolocation) {
            return await detectViaIp("unsupported", "Browser does not support Geolocation API.");
        }

        const permState = await getPermissionState();
        if (permState === "denied") {
            return await detectViaIp("denied", "Location permission is blocked in your browser.");
        }

        const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
        const attempts = isMobile
            ? [
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
                { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 }
              ]
            : [
                // Desktop Windows/macOS resolves Wi-Fi location almost instantly with enableHighAccuracy: false
                { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 },
                { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
              ];

        let lastErr = null;
        for (const opts of attempts) {
            try {
                const pos = await requestPosition(opts);
                const lat = Number(pos.coords.latitude.toFixed(5));
                const lon = Number(pos.coords.longitude.toFixed(5));
                const acc = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
                // Wait up to 1.8s for readable place name without holding up hospitals long
                const place = await Promise.race([
                    resolvePlaceName(lat, lon),
                    new Promise(r => setTimeout(() => r(null), 1800))
                ]);
                return {
                    lat,
                    lon,
                    accuracy: acc,
                    label: place
                        ? `${place} (Live GPS${acc ? `, ±${acc}m` : ""})`
                        : `Live GPS (${lat}, ${lon})${acc ? ` ±${acc}m` : ""}`,
                    method: "gps"
                };
            } catch (err) {
                lastErr = err;
                if (err && err.code === 1) {
                    return await detectViaIp("denied", err.message || "Permission denied.");
                }
            }
        }

        const reason = lastErr && lastErr.code === 3 ? "timeout" : "unavailable";
        return await detectViaIp(reason, lastErr ? lastErr.message : "Device GPS unavailable.");
    }

    function renderMap(containerId, center, facilities) {
        const el = document.getElementById(containerId);
        if (!el || typeof L === "undefined") return;

        el.classList.remove("hidden");
        if (maps[containerId]) {
            maps[containerId].remove();
            delete maps[containerId];
        }

        const map = L.map(containerId).setView([center.lat, center.lon], 13);
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: "&copy; OpenStreetMap contributors",
            maxZoom: 19
        }).addTo(map);

        const group = [];
        const userMarker = L.circleMarker([center.lat, center.lon], {
            radius: 10,
            color: "#1d4ed8",
            fillColor: "#3b82f6",
            fillOpacity: 0.95,
            weight: 3
        }).addTo(map).bindPopup(`<strong>Your Location</strong><br>${window.SharnaStorage.escapeHtml(center.label)}`);
        group.push(userMarker);

        (facilities || []).slice(0, 25).forEach(h => {
            const marker = L.circleMarker([h.lat, h.lon], {
                radius: 7,
                color: "#0D8A8C",
                fillColor: "#14b8a6",
                fillOpacity: 0.9,
                weight: 2
            }).addTo(map);

            marker.bindPopup(`
                <div style="min-width:180px;font-family:Inter,sans-serif;font-size:12px;">
                    <strong>${window.SharnaStorage.escapeHtml(h.name)}</strong><br>
                    <span style="color:#0D8A8C;font-weight:600;">${h.distance_km} km away</span><br>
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
