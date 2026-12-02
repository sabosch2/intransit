/*
  map.js - the interactive trip map on map.html.
  Stops come from map-data.js; the route is drawn through them in order.
  Clicking a pin opens a card for that post.
*/
function initTripMap(elementId, options) {
  options = options || {};
  var stops = window.TRIP_STOPS || [];
  var accent = '#d2691e';

  var map = L.map(elementId, {
    zoomControl: true,
    scrollWheelZoom: options.scrollWheelZoom !== false,
    worldCopyJump: false
  });

  // Light grey base map with place names on top (Esri, free with attribution).
  var esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  L.tileLayer(esri + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16,
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
  }).addTo(map);

  // State borders sit between the base map and the place names.
  map.createPane('labels');
  map.getPane('labels').style.zIndex = 450;
  map.getPane('labels').style.pointerEvents = 'none';
  if (window.US_STATE_BORDERS) {
    L.polyline(window.US_STATE_BORDERS, {
      color: '#a8a59b', weight: 1, opacity: 0.9, interactive: false
    }).addTo(map);
  }
  if (window.US_OUTLINE) {
    L.polyline(window.US_OUTLINE, {
      color: '#8f8c83', weight: 1.2, opacity: 0.9, interactive: false
    }).addTo(map);
  }
  L.tileLayer(esri + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 16, pane: 'labels'
  }).addTo(map);

  var starIcon = L.divIcon({
    className: 'trip-marker trip-marker--start',
    html: '<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">' +
          '<path d="M12 2.2l2.9 6.1 6.7.8-4.9 4.6 1.3 6.6L12 17l-6 3.3 1.3-6.6L2.4 9.1l6.7-.8z" ' +
          'fill="' + accent + '" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    iconSize: [34, 34],
    iconAnchor: [17, 18],
    popupAnchor: [0, -14]
  });

  var dotIcon = L.divIcon({
    className: 'trip-marker trip-marker--post',
    html: '<span></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -8]
  });

  // A place we stayed: grey, no card. Hover shows its name.
  var stayIcon = L.divIcon({
    className: 'trip-marker trip-marker--stay',
    html: '<span></span>',
    iconSize: [12, 12],
    iconAnchor: [6, 6]
  });

  // Decode a Google encoded polyline (precision 5) into [lat, lng] pairs.
  function decodePolyline(str) {
    var i = 0, lat = 0, lng = 0, out = [];
    while (i < str.length) {
      for (var k = 0; k < 2; k++) {
        var b, shift = 0, result = 0;
        do { b = str.charCodeAt(i++) - 63; result |= (b & 31) << shift; shift += 5; } while (b >= 32);
        var d = (result & 1) ? ~(result >> 1) : (result >> 1);
        if (k === 0) lat += d; else lng += d;
      }
      out.push([lat / 1e5, lng / 1e5]);
    }
    return out;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  var points = [];
  stops.forEach(function (s, i) {
    var ll = [s.lat, s.lng];
    points.push(ll);

    if (s.stay) {
      L.marker(ll, { icon: stayIcon, keyboard: false, zIndexOffset: -100 })
        .addTo(map)
        .bindTooltip(esc(s.place) + (s.date ? ' · ' + esc(s.date) : ''), {
          direction: 'top', offset: [0, -6], className: 'trip-label'
        });
      return;
    }

    var html =
      '<a class="trip-popup" href="' + esc(s.url) + '">' +
        (s.cover ? '<img src="' + esc(s.cover) + '" alt="" />' : '') +
        '<span class="trip-popup-body">' +
          '<span class="trip-popup-meta">' + esc(s.date) + ' · ' + esc(s.place) +
            (s.start ? ' · <strong>Start</strong>' : '') + '</span>' +
          '<span class="trip-popup-title">' + esc(s.title) + '</span>' +
          '<span class="trip-popup-link">Read the post →</span>' +
        '</span>' +
      '</a>';
    var marker = L.marker(ll, {
      icon: s.start ? starIcon : dotIcon,
      title: s.title,
      zIndexOffset: s.start ? 1000 : i
    }).addTo(map).bindPopup(html, { maxWidth: 260, minWidth: 220 });

    if (options.onSelect) {
      marker.on('click', function () { options.onSelect(s); });
    }

    if (s.start) {
      marker.bindTooltip('Start · ' + s.place, {
        permanent: true, direction: 'right', offset: [16, 0], className: 'trip-label'
      });
    }
  });

  // Road routes (route-data.js): a solid line along the roads we drove.
  var routes = window.TRIP_ROUTES || {};
  var framed = points.slice();
  Object.keys(routes).forEach(function (leg) {
    var line = decodePolyline(routes[leg]);
    framed = framed.concat(line);
    L.polyline(line, { color: accent, weight: 3, opacity: 0.9, lineJoin: 'round' }).addTo(map);
  });

  // Dotted line from stop to stop, except into a stop whose leg has a road route.
  function dotted(run) {
    if (run.length > 1) {
      L.polyline(run, { color: accent, weight: 3, opacity: 0.85, dashArray: '1 7', lineCap: 'round' }).addTo(map);
    }
  }
  var run = [];
  stops.forEach(function (s, i) {
    if (i > 0 && s.leg && routes[s.leg]) {
      dotted(run);
      run = [];
    }
    run.push([s.lat, s.lng]);
  });
  dotted(run);

  // Frame every stop and route. Close-together stops stay at a regional zoom so
  // the pins don't overlap; the view widens on its own as the route grows.
  if (framed.length) {
    map.fitBounds(L.latLngBounds(framed), { padding: [60, 60], maxZoom: 6 });
  } else {
    map.fitBounds([[24.5, -125], [49.5, -66.5]]);
  }

  window.addEventListener('resize', function () { map.invalidateSize(); });
  return map;
}

// The full-screen Map page.
if (document.getElementById('trip-map')) {
  initTripMap('trip-map');
}
