import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { useEffect } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

// Vite-bundled marker images (Leaflet's default icon paths break under bundlers)
L.Marker.prototype.options.icon = L.icon({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow, iconSize: [25, 41], iconAnchor: [12, 41] });

const TN_CENTER: [number, number] = [11.1271, 78.6569]; // Tamil Nadu

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(Number(e.latlng.lat.toFixed(7)), Number(e.latlng.lng.toFixed(7))) });
  return null;
}
function Recenter({ pos }: { pos?: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    if (pos) map.setView(pos, Math.max(map.getZoom(), 13));
  }, [pos?.[0], pos?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** OpenStreetMap pin picker for site locations; shows the geofence radius */
export function MapPicker({ lat, lng, radius, onPick, height = 280 }: { lat?: number | null; lng?: number | null; radius?: number | null; onPick?: (lat: number, lng: number) => void; height?: number }) {
  const pos = lat != null && lng != null ? ([Number(lat), Number(lng)] as [number, number]) : undefined;
  return (
    <MapContainer center={pos ?? TN_CENTER} zoom={pos ? 14 : 7} style={{ height, width: '100%', borderRadius: 8, zIndex: 0 }}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {onPick && <ClickHandler onPick={onPick} />}
      <Recenter pos={pos} />
      {pos && <Marker position={pos} />}
      {pos && radius ? <Circle center={pos} radius={Number(radius)} pathOptions={{ color: '#1677ff', fillOpacity: 0.1 }} /> : null}
    </MapContainer>
  );
}
