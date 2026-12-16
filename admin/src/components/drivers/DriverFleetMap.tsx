import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../services/api';

type FleetDriver = {
  id: string;
  name: string;
  phone: string | null;
  driverAvailable: boolean;
  driverLastLatitude: number | null;
  driverLastLongitude: number | null;
  driverLocationUpdatedAt: string | null;
};
type DriversResponse = { items: FleetDriver[]; total: number };

const FRESH_MS = 5 * 60 * 1000;
const TILE_SIZE = 256;
const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 500;

function worldPoint(latitude: number, longitude: number, zoom: number) {
  const sin = Math.sin((latitude * Math.PI) / 180);
  const scale = TILE_SIZE * 2 ** zoom;
  return {
    x: ((longitude + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}
function isFresh(driver: FleetDriver, now: number) {
  if (driver.driverLastLatitude == null || driver.driverLastLongitude == null || !driver.driverLocationUpdatedAt) return false;
  const timestamp = new Date(driver.driverLocationUpdatedAt).getTime();
  const age = now - timestamp;
  return Number.isFinite(timestamp) && age >= -60_000 && age <= FRESH_MS;
}
function formatAge(value: string | null) {
  if (!value) return 'Aucune position';
  const age = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  return age < 1 ? 'À l’instant' : `Il y a ${age} min`;
}

export default function DriverFleetMap() {
  const [drivers, setDrivers] = useState<FleetDriver[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const firstPage = await apiRequest<DriversResponse>('/drivers?status=ACTIVE&page=1&limit=100');
      const pageCount = Math.ceil(firstPage.total / 100);
      const remainingPages = await Promise.all(
        Array.from({ length: Math.max(0, pageCount - 1) }, (_, index) =>
          apiRequest<DriversResponse>(`/drivers?status=ACTIVE&page=${index + 2}&limit=100`),
        ),
      );
      const allDrivers = [ ...firstPage.items, ...remainingPages.flatMap((page) => page.items) ];
      setDrivers(allDrivers);
      setTotal(firstPage.total);
      setRefreshedAt(new Date());
      setNow(Date.now());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Chargement de la flotte impossible.');
      setDrivers([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const interval = window.setInterval(() => { void load(); }, 60_000);
    return () => window.clearInterval(interval);
  }, [load]);

  const freshDrivers = useMemo(() => drivers.filter((driver) => isFresh(driver, now)), [drivers, now]);
  const availableFresh = freshDrivers.filter((driver) => driver.driverAvailable);
  const staleCount = drivers.filter((driver) => driver.driverLastLatitude != null && !isFresh(driver, now)).length;
  const center = useMemo(() => {
    if (!freshDrivers.length) return { latitude: 12.6392, longitude: -8.0029 };
    const latitudes = freshDrivers.map((driver) => driver.driverLastLatitude as number).sort((a, b) => a - b);
    const longitudes = freshDrivers.map((driver) => driver.driverLastLongitude as number).sort((a, b) => a - b);
    const middle = Math.floor(freshDrivers.length / 2);
    return {
      latitude: latitudes.length % 2 ? latitudes[middle] : (latitudes[middle - 1] + latitudes[middle]) / 2,
      longitude: longitudes.length % 2 ? longitudes[middle] : (longitudes[middle - 1] + longitudes[middle]) / 2,
    };
  }, [freshDrivers]);

  const zoom = useMemo(() => {
    if (!freshDrivers.length) return 13;
    for (let candidate = 15; candidate >= 7; candidate -= 1) {
      const projected = freshDrivers.map((driver) => worldPoint(
        driver.driverLastLatitude as number,
        driver.driverLastLongitude as number,
        candidate,
      ));
      const xs = projected.map((point) => point.x);
      const ys = projected.map((point) => point.y);
      const width = Math.max(...xs) - Math.min(...xs);
      const height = Math.max(...ys) - Math.min(...ys);
      if (width <= VIEW_WIDTH - 120 && height <= VIEW_HEIGHT - 100) return candidate;
    }
    return 7;
  }, [freshDrivers]);
  const centerWorld = worldPoint(center.latitude, center.longitude, zoom);
  const minTileX = Math.floor((centerWorld.x - VIEW_WIDTH / 2) / TILE_SIZE);
  const maxTileX = Math.floor((centerWorld.x + VIEW_WIDTH / 2) / TILE_SIZE);
  const minTileY = Math.floor((centerWorld.y - VIEW_HEIGHT / 2) / TILE_SIZE);
  const maxTileY = Math.floor((centerWorld.y + VIEW_HEIGHT / 2) / TILE_SIZE);
  const tiles = [];
  const maxTile = 2 ** zoom;
  for (let tileY = Math.max(0, minTileY); tileY <= Math.min(maxTile - 1, maxTileY); tileY += 1) {
    for (let tileX = minTileX; tileX <= maxTileX; tileX += 1) {
      const x = tileX * TILE_SIZE - centerWorld.x + VIEW_WIDTH / 2;
      const y = tileY * TILE_SIZE - centerWorld.y + VIEW_HEIGHT / 2;
      tiles.push({ key: `${tileX}-${tileY}`, x, y, url: `https://tile.openstreetmap.org/${zoom}/${((tileX % maxTile) + maxTile) % maxTile}/${tileY}.png` });
    }
  }

  return (
    <section className="driver-fleet-map panel content-panel" aria-label="Carte des livreurs actifs">
      <div className="driver-fleet-map-heading">
        <div><p className="small-label">Géolocalisation opérationnelle</p><h3>Carte des livreurs actifs</h3><p className="helper-text">Seules les positions reçues au cours des 5 dernières minutes apparaissent sur la carte.</p></div>
        <button type="button" className="ghost-btn" onClick={() => void load()} disabled={loading}>{loading ? 'Chargement…' : 'Actualiser'}</button>
      </div>
      <div className="driver-fleet-kpis">
        <div><strong>{total}</strong><span>Comptes actifs</span></div>
        <div><strong>{freshDrivers.length}</strong><span>Positions récentes</span></div>
        <div><strong>{availableFresh.length}</strong><span>Disponibles avec GPS récent</span></div>
        <div><strong>{staleCount}</strong><span>Positions anciennes</span></div>
      </div>
      {error && <div className="error-box">{error}</div>}
      {loading && drivers.length === 0 ? <div className="empty-state"><p>Chargement des positions…</p></div> : (
        <div className="driver-fleet-map-layout">
          <div className="driver-fleet-map-frame">
            <svg viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`} role="img" aria-label={`Carte OpenStreetMap, niveau de zoom ${zoom}, avec les positions GPS récentes des livreurs`}>
              <rect width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="#edf0e9" />
              {tiles.map((tile) => <image key={tile.key} href={tile.url} x={tile.x} y={tile.y} width={TILE_SIZE} height={TILE_SIZE} />)}
              {freshDrivers.map((driver, index) => {
                const point = worldPoint(driver.driverLastLatitude as number, driver.driverLastLongitude as number, zoom);
                const x = point.x - centerWorld.x + VIEW_WIDTH / 2;
                const y = point.y - centerWorld.y + VIEW_HEIGHT / 2;
                if (x < 0 || x > VIEW_WIDTH || y < 0 || y > VIEW_HEIGHT) return null;
                return <g key={driver.id} className="driver-fleet-pin">
                  <circle cx={x} cy={y} r="15" fill={driver.driverAvailable ? '#176b48' : '#a97832'} stroke="#fff" strokeWidth="3" />
                  <text x={x} y={y + 4} textAnchor="middle" fill="#fff" fontSize="11" fontWeight="700">{index + 1}</text>
                  <title>{driver.name} · {driver.driverAvailable ? 'Disponible' : 'Indisponible'} · {formatAge(driver.driverLocationUpdatedAt)}</title>
                </g>;
              })}
            </svg>
            <div className="driver-fleet-map-attribution">© OpenStreetMap contributors</div>
            {freshDrivers.length === 0 && <div className="driver-fleet-map-empty">Aucune position récente à afficher</div>}
          </div>
          <aside className="driver-fleet-list">
            <div className="driver-fleet-list-heading"><strong>Positions reçues</strong><span>{freshDrivers.length}</span></div>
            {freshDrivers.length ? freshDrivers.map((driver, index) => (
              <article key={driver.id}>
                <span className={driver.driverAvailable ? 'driver-fleet-number available' : 'driver-fleet-number unavailable'}>{index + 1}</span>
                <div><strong>{driver.name}</strong><small>{driver.phone || 'Téléphone non renseigné'} · {formatAge(driver.driverLocationUpdatedAt)}</small></div>
                <span className={driver.driverAvailable ? 'driver-fleet-state available' : 'driver-fleet-state unavailable'}>{driver.driverAvailable ? 'Disponible' : 'Indisponible'}</span>
              </article>
            )) : <p className="helper-text">Les livreurs actifs apparaîtront ici dès qu’une position GPS récente sera reçue.</p>}
          </aside>
        </div>
      )}
      <p className="driver-fleet-map-footnote">Actualisation automatique chaque minute. Le partage GPS dépend de l’activation volontaire dans l’application livreur et s’interrompt lorsque celle-ci passe en arrière-plan. {refreshedAt ? `Dernière actualisation : ${refreshedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.` : ''}</p>
    </section>
  );
}
