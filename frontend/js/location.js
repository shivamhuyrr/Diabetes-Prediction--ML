// Sharna Healthcare — Smart GPS + IP Location & Interactive Map

window.SharnaLocation = (function () {
    const maps = {};

    async function detectLocation() {
        // 1. Try browser geolocation with fast Wi-Fi/Network accuracy
        if (navigator.geolocation) {
            try {
                const pos = await new Promise((resolve, reject) => {
                    navigator.geolocation.getCurrentPosition(resolve, reject, {
                        enableHighAccuracy: false,
                        timeout: 6000,
                        maximumAge: 120000
                    });
                });
                const lat = Number(pos.coords.latitude.toFixed(5));
                const lon = Number(pos.coords.longitude.toFixed(5));
                return { lat, lon, label: `Live GPS (${lat}, ${lon})`, method: "gps" };
            } catch {
                // Continue silently to IP fallback
            }
        }

        // 2. Client-side IP geolocation fallback
        try {
            const res = await fetch("https://ipwho.is/");
            const data = await res.json();
            if (data && data.success && data.latitude && data.longitude) {
                const city = [data.city, data.region].filter(Boolean).join(", ");
                return {
                    lat: Number(data.latitude),
                    lon: Number(data.longitude),
                    label: city ? `${city} (Approx. IP Location)` : "Approximate IP Location",
                    method: "ip"
                };
            }
        } catch {
            // Try backend IP fallback next
        }

        // 3. Backend IP geolocation fallback
        const backendIp = await window.SharnaApi.getJson("/ip-location", 8000);
        return {
            lat: backendIp.lat,
            lon: backendIp.lon,
            label: `${backendIp.label} (Approx. IP Location)`,
            method: "ip"
        };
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
