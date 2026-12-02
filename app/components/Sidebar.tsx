import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { GrFormPrevious } from 'react-icons/gr';
import { GrFormNext } from 'react-icons/gr';
import { TbView360 } from 'react-icons/tb';
import { Search, X } from 'lucide-react';
import '@/app/styles/sidebar.css';
import axios from 'axios';
import Image from 'next/image';
import { useSession } from 'next-auth/react';
import { Spinner } from '@nextui-org/react';
import { useApi } from '@/context/ApiContext';
import SelectSidebar from './selectUI/SelectSidebar';
import { getVehicleSidebarImage } from './settings/vehicleIcons';

interface SidebarProps {
  centerMap: () => void;
  centerUnit: (
    coords: { latitud: number; longitud: number },
    deviceId?: string,
  ) => void;
  onFilteredIdsChange?: (ids: string[] | null) => void;
  sharedDeviceList?: UnidadData[];
  /** Muestra los íconos de ignición y combustible (solo el mapa principal de /trackvelnew) */
  mostrarTelemetria?: boolean;
}

interface UnidadData {
  deviceId: string;
  lastValidSpeed: number;
  lastValidLatitude: number;
  lastValidLongitude: number;
  // Solo si la API trae el dato; sin dato no se muestra el ícono
  ignicion?: boolean;
  combustiblePct?: number;
}

function colorCombustible(pct: number): string {
  if (pct < 15) return '#dc2626';
  if (pct < 30) return '#f59e0b';
  return '#16a34a';
}

/** Ícono de motor sólido: verde = ignición encendida, gris = apagada */
function IconoMotor({ encendida }: { encendida: boolean }) {
  const color = encendida ? '#16a34a' : '#6b7280';
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path
        fill={color}
        d="M7 4v2h3v2H7L5 10v3H3v-3H1v8h2v-3h2v3h3l2 2h8v-4h2v3h3V9h-3v3h-2V8h-6V6h3V4H7z"
      />
      <path d="M9.5 12.5h6M9.5 15.5h6" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

/** Ícono de combustible: surtidor sólido que se "llena" de abajo hacia arriba según el % */
function IconoCombustible({ pct }: { pct: number }) {
  const id = React.useId().replace(/:/g, '');
  const p = Math.max(0, Math.min(100, pct));
  const color = colorCombustible(p);
  // El cuerpo del surtidor va de y=3 a y=21
  const yNivel = 21 - 18 * (p / 100);
  const surtidor =
    'M18 10a1 1 0 0 1-1-1 1 1 0 0 1 1-1 1 1 0 0 1 1 1 1 1 0 0 1-1 1m-6 0H6V5h6m7.77 2.23.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33a2.5 2.5 0 0 0 2.5 2.5c.36 0 .69-.08 1-.21v7.21a1 1 0 0 1-1 1 1 1 0 0 1-1-1V14a2 2 0 0 0-2-2h-1V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v16h10v-7.5h1.5v5a2.5 2.5 0 0 0 2.5 2.5 2.5 2.5 0 0 0 2.5-2.5V9c0-.69-.28-1.32-.73-1.77z';
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden>
      <defs>
        <clipPath id={`nivel-${id}`}>
          <rect x="0" y={yNivel} width="24" height={24 - yNivel} />
        </clipPath>
      </defs>
      {/* Parte vacía en el mismo color pero claro: así el rojo/ámbar se nota aunque quede poco */}
      <path d={surtidor} fill={color} fillOpacity={0.28} />
      <path d={surtidor} fill={color} clipPath={`url(#nivel-${id})`} />
    </svg>
  );
}

function getColorBySpeed(speed: number): string {
  if (speed < 1) return '#FF0000';
  if (speed <= 20) return '#f69300';
  if (speed <= 45) return '#319602';
  return '#0066FF';
}

export default function Sidebar({ centerMap, centerUnit, onFilteredIdsChange, sharedDeviceList, mostrarTelemetria = false }: SidebarProps) {
  const { data: session } = useSession();
  const [unidades, setUnidades] = useState<UnidadData[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [showDropdown, setShowDropdown] = useState(true);
  const [lastCheckedId, setLastCheckedId] = useState<string | null>(null);
  const [idLoading, setIsLoading] = useState(true);
  const { baseUrl } = useApi();

  const [rutaSeleccionada, setRutaSeleccionada] = useState('');
  const [filteredDeviceIds, setFilteredDeviceIds] = useState<string[] | null>(null);
  const [filtroMovimiento, setFiltroMovimiento] = useState<'todos' | 'movimiento' | 'detenidas'>('todos');
  const [, setIconsVersion] = useState(0);

  useEffect(() => {
    const onSettings = (e: Event) => {
      if ((e as CustomEvent)?.detail?.key === 'icons') {
        setIconsVersion((v) => v + 1);
      }
    };
    window.addEventListener('trackvel:settings-updated', onSettings);
    return () => window.removeEventListener('trackvel:settings-updated', onSettings);
  }, []);

  // Estados para el polling de API
  const [connectionStatus, setConnectionStatus] = useState<'Connecting' | 'Connected' | 'Disconnected'>('Disconnected');
  const [isPollingActive, setIsPollingActive] = useState(false);
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  const username = useMemo(() => {
    return localStorage.getItem('currentUser') || session?.user?.username || '';
  }, [session]);

  // Función para obtener datos de la API
  const fetchDataFromAPI = useCallback(async () => {
    if (!username || !baseUrl) {
      return;
    }

    try {
      setConnectionStatus('Connecting');
      
      const response = await axios.get(
        `${baseUrl}/api/DeviceList/simplified/${username}`
      );

      if (response.data && Array.isArray(response.data)) {
        const unidadesFormateadas = response.data.map((item: any) => ({
          deviceId: item.DeviceId || item.deviceId || '',
          lastValidSpeed: item.LastValidSpeed || item.lastValidSpeed || 0,
          lastValidLatitude: item.LastValidLatitude || item.lastValidLatitude || 0,
          lastValidLongitude: item.LastValidLongitude || item.lastValidLongitude || 0,        }));
        
        setUnidades(unidadesFormateadas);
        setIsLoading(false);
        setConnectionStatus('Connected');
        setIsPollingActive(true);
      }
    } catch (error) {
      console.error('Error al obtener datos de la API:', error);
      setConnectionStatus('Disconnected');
      setIsLoading(false);
      setIsPollingActive(false);
    }
  }, [username, baseUrl]);

  useEffect(() => {
    if (sharedDeviceList) {
      setUnidades(sharedDeviceList);
      setIsLoading(false);
      setConnectionStatus('Connected');
      setIsPollingActive(true);
      return;
    }

    if (username && baseUrl) {
      fetchDataFromAPI();

      pollingIntervalRef.current = setInterval(() => {
        fetchDataFromAPI();
      }, 20000);
    }

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [username, baseUrl, fetchDataFromAPI, sharedDeviceList]);

  useEffect(() => {
    const fetchFiltroSedapal = async () => {
      if (rutaSeleccionada && rutaSeleccionada !== 'Todas') {
        try {
          const response = await axios.get(
            `${baseUrl}/api/Reporting/filtersedapal?rutadefault=${encodeURIComponent(rutaSeleccionada)}`,
          );
          const ids = response.data;
          setFilteredDeviceIds(ids);
          onFilteredIdsChange?.(ids);
        } catch (error) {
          console.error('Error al obtener filtros de Sedapal:', error);
          setFilteredDeviceIds([]);
          onFilteredIdsChange?.([]);
        }
      } else {
        setFilteredDeviceIds(null);
        onFilteredIdsChange?.(null);
      }
    };

    if (username === 'sedapal') {
      fetchFiltroSedapal();
    }
  }, [rutaSeleccionada, baseUrl, username, onFilteredIdsChange]);

  // Cleanup al desmontar el componente
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, []); 


  const showMenu = () => {
    setShowDropdown(true);
  };

  const hideMenu = () => {
    setShowDropdown(false);
  };

  const handleSelectUnit = useCallback(
    (coords: { latitud: number; longitud: number }, deviceId?: string) => {
      centerUnit(coords, deviceId);
    },
    [centerUnit],
  );

  const handleCheckboxChange = useCallback((id: string) => {
    setLastCheckedId(id);
  }, []);

const filteredUnidades = useMemo(() => {
  // Función para ordenar deviceID alfabética y numéricamente
  const sortDeviceIds = (a: UnidadData, b: UnidadData) => {
    const deviceA = a.deviceId.toLowerCase();
    const deviceB = b.deviceId.toLowerCase();
    
    // Usar localeCompare con opciones numéricas para un ordenamiento natural
    return deviceA.localeCompare(deviceB, undefined, {
      numeric: true,
      sensitivity: 'base'
    });
  };

  const baseFiltrado = unidades.filter((unidad) =>
    unidad.deviceId.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  let resultado = baseFiltrado;
  
  // Aplicar filtro de ruta (Sedapal)
  if (filteredDeviceIds) {
    resultado = resultado.filter((unidad) =>
      filteredDeviceIds.includes(unidad.deviceId.toLowerCase()),
    );
  }


  // Aplicar filtro de movimiento/detenidas
  if (filtroMovimiento === 'movimiento') {
    resultado = resultado.filter((unidad) => unidad.lastValidSpeed >= 1);
    
  } else if (filtroMovimiento === 'detenidas') {
    resultado = resultado.filter((unidad) => unidad.lastValidSpeed === 0);
  }

  // Ordenar alfabética y numéricamente
  return resultado.sort(sortDeviceIds);
}, [unidades, searchTerm, filteredDeviceIds, filtroMovimiento]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
  };

  const metricas = useMemo(() => {
    let mov = 0;
    let det = 0;
    unidades.forEach((u) => {
      if (u.lastValidSpeed >= 1) mov++;
      else det++;
    });
    return {
      total: unidades.length,
      movimiento: mov,
      detenidas: det,
    };
  }, [unidades]);

  return (
    <div className="sidebarScroll">
      <input
        type="radio"
        name="opcion"
        id="muestra"
        onClick={showMenu}
        defaultChecked={showDropdown}
      />
      <input
        type="radio"
        name="opcion"
        id="oculta"
        onClick={hideMenu}
        defaultChecked={!showDropdown}
      />

      <div className="desplegable bg-white" style={{ width: '300px' }}>
        <label
          className="previos"
          htmlFor="muestra"
          id="label-muestra"
          title="Despliega Menu"
        >
          <div className="nombreP bg-[#113EB9]">
            <GrFormNext size={25} />
          </div>
        </label>

        <label
          className="previos"
          htmlFor="oculta"
          id="label-oculta"
          title="Oculta Menu"
        >
          <div className="nombreP bg-[#113EB9]">
            <GrFormPrevious size={25} />
          </div>
        </label>

        <div className="menu">
          <div className="unidades bg-[#113EB9]">
            <div className="flex items-center gap-2">
              <span className="tracking-wide">TOTAL DE UNIDADES: {filteredUnidades.length} </span>
           
            </div>
            <div className="imap">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  centerMap();
                }}
                className="hover:text-blue-200 hover:bg-white/10 transition-colors p-1 flex items-center justify-center rounded focus:outline-none"
                title="Centrar mapa general"
              >
                <TbView360 size={22} />
              </button>
            </div>
          </div>

          <div className="sb2-search">
            <Search className="sb2-search-icon" size={15} />
            <input
              className="sb2-search-input"
              type="text"
              placeholder="Buscar unidad"
              value={searchTerm}
              onChange={handleSearchChange}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="sb2-search-clear"
                title="Limpiar búsqueda"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="sb2-tabs">
            {(
              [
                { key: 'todos', label: 'Todas', count: metricas.total },
                { key: 'movimiento', label: 'En marcha', count: metricas.movimiento },
                { key: 'detenidas', label: 'Detenidas', count: metricas.detenidas },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFiltroMovimiento(tab.key)}
                className={`sb2-tab ${filtroMovimiento === tab.key ? 'sb2-tab-active' : ''}`}
              >
                {tab.label}
                <span className="sb2-tab-count">{tab.count}</span>
              </button>
            ))}
          </div>

          {username === 'sedapal' && (
            <div className="search">
              <SelectSidebar onRutaChange={setRutaSeleccionada} />
            </div>
          )}

          <div className="sb2-colhead">
            <span>Placa</span>
            <span>Vel</span>
          </div>

          <div className="unidadesScroll sb2-list flex-1 min-h-0 overflow-y-auto">
            {idLoading ? (
              <div className="h-[400px] flex items-center justify-center w-full">
                <Spinner />
              </div>
            ) : filteredUnidades.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-gray-500">
                <Search size={28} className="text-gray-400 mb-2 opacity-50" />
                <p className="text-xs font-semibold text-gray-700">
                  Sin unidades encontradas
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Prueba con otro código o filtro
                </p>
              </div>
            ) : (
              filteredUnidades.map((unidad) => {
                const codigo = unidad.deviceId.toUpperCase();
                const speed = Math.round(unidad.lastValidSpeed);
                return (
                  <button
                    key={unidad.deviceId}
                    type="button"
                    className={`sb2-row ${lastCheckedId === codigo ? 'sb2-row-active' : ''}`}
                    onClick={() => {
                      handleCheckboxChange(codigo);
                      handleSelectUnit(
                        {
                          latitud: unidad.lastValidLatitude,
                          longitud: unidad.lastValidLongitude,
                        },
                        codigo,
                      );
                    }}
                    title={`Clic para centrar ${codigo}`}
                  >
                    <span
                      className="sb2-dot"
                      style={{ backgroundColor: getColorBySpeed(unidad.lastValidSpeed) }}
                    />
                    {(() => {
                      const imgSrc = getVehicleSidebarImage(
                        codigo,
                        username === 'dguevara' ? '/dguevara.webp' : undefined,
                      );
                      return imgSrc.startsWith('data:') ? (
                        <img
                          src={imgSrc}
                          alt=""
                          width={44}
                          height={24}
                          className="sb2-car object-contain"
                        />
                      ) : (
                        <Image
                          src={imgSrc}
                          alt=""
                          width={44}
                          height={24}
                          className="sb2-car object-contain"
                        />
                      );
                    })()}
                    <span className="sb2-plate">{codigo}</span>
                    {mostrarTelemetria && (unidad.ignicion !== undefined || unidad.combustiblePct !== undefined) && (
                    <span className="sb2-tel">
                      {unidad.ignicion !== undefined && (
                        <span title={unidad.ignicion ? 'Ignición encendida' : 'Ignición apagada'}>
                          <IconoMotor encendida={unidad.ignicion} />
                        </span>
                      )}
                      {unidad.combustiblePct !== undefined && (
                        <span title={`Combustible ${Math.round(unidad.combustiblePct)} %`}>
                          <IconoCombustible pct={unidad.combustiblePct} />
                        </span>
                      )}
                    </span>
                    )}
                    <span className={`sb2-speed ${speed >= 1 ? 'sb2-speed-moving' : ''}`}>
                      {speed}km/h
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}