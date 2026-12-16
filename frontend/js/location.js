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

    async function reverseGeocodeLabel(lat, lon) {
        try {
            const res = await window.SharnaApi.postJson("/reverse-geocode", { lat, lon }, 6000);
            if (res && res.label) return res.label;
        } catch {}
        return `${lat}, ${lon}`;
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
                url: "https://ipapi.co/json/",
                parse: d => d && !d.error && d.latitude && d.longitude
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

        const backendIp = await window.SharnaApi.getJson("/ip-location", 10000);
        return {
            lat: backendIp.lat,
            lon: backendIp.lon,
            label: `${backendIp.label} (Approx. IP)`,
            method: "ip",
            reason
        };
    }

    async function detectLocation() {
        const permState = await getPermissionState();

        if (navigator.geolocation && permState !== "denied") {
            try {
                const pos = await new Promise((resolve, reject) => {
                    navigator.geolocation.getCurrentPosition(resolve, reject, {
                        enableHighAccuracy: false,
                        timeout: 15000,
                        maximumAge: 60000
                    });
                });
                const lat = Number(pos.coords.latitude.toFixed(5));
                const lon = Number(pos.coords.longitude.toFixed(5));
                const place = await reverseGeocodeLabel(lat, lon);
                return { lat, lon, label: `${place} (Live GPS)`, method: "gps" };
            } catch (err) {
                const reason = err && err.code === 1 ? "denied" : "unavailable";
                return await detectViaIp(reason);
            }
        }

        return await detectViaIp(permState === "denied" ? "denied" : "unsupported");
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
        renderMap
    };
})();
