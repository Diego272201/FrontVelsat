'use client';
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import '@/app/styles/popup.css';
import Sidebar from '../components/Sidebar';
import { useSession } from 'next-auth/react';
import Loader from '../components/Loader';
import { useApi } from '@/context/ApiContext';
import { toast, Toaster } from 'sonner';
import GoogleMapComponent from '../components/GoogleMapComponent';
import { useMapInstance } from '@/hooks/useMapInstance';
import { useGoogleMaps } from '@/context/GoogleMapsContext';
import ExpiryAlerts from '../components/ExpiryAlerts';
import FollowUnitCamera from '../components/FollowUnitCamera';
import ShareUnitDrawer from '../components/ShareUnitDrawer';
import {
  getCurrentUser,
  loadSettings,
  getAlertSoundConfig,
  getSpeedLimitForUnit,
} from '@/app/components/settings/useUserSettings';
import {
  claimOnce,
  notifyAlert,
  stopLoopingAlertSound,
} from '@/app/components/settings/alertNotifier';
import { OVERSPEED_NOTIFY_WINDOW_MS } from '@/app/trackvelnew/geocercas/useGeofenceSignalR';
import { isCurrentlyQuietHours } from '@/app/components/settings/mockData';
import { useMarkerClustering } from '@/app/components/settings/useMarkerClustering';
import { resolveVehicleMarkerSpec } from '@/app/components/settings/vehicleIcons';
import { isSinglePopupMode } from '@/app/components/settings/localPrefs';
import { VELSAT_TOAST_CLASS } from '@/app/components/settings/velsatToast';
import { getActiveAnnouncements } from '@/app/components/announcements/announcements';
import TelemetriaPanel from './TelemetriaPanel';
import {
  conVelocidadCan,
  leerTelemetria,
  tieneTelemetria,
} from './telemetriaTeltonika';

function sanitize(value: string): string {
  const el = document.createElement('div');
  el.textContent = value;
  return el.innerHTML;
}

/** Id del aviso de exceso de velocidad de una unidad (uno por unidad) */
const overspeedAlertId = (deviceId: string) => `overspeed-${deviceId.toUpperCase()}`;

function readFollowPreference(): boolean {
  try {
    return loadSettings(getCurrentUser()).preferences?.followSelectedUnit !== false;
  } catch {
    return true;
  }
}

const COLOR_MAP: Record<string, string> = {
  'bg-sky-300': '#7dd3fc',
  'border-sky-300': '#7dd3fc',
  'border-t-sky-300': '#7dd3fc',
  'bg-green-400': '#4ade80',
  'border-green-400': '#4ade80',
  'border-t-green-400': '#4ade80',
  'bg-yellow-400': '#facc15',
  'border-yellow-400': '#facc15',
  'border-t-yellow-400': '#facc15',
  'bg-red-500': '#ef4444',
  'bg-white': '#ffffff',
  'bg-green-500': '#22c55e',
  'bg-orange-500': '#ffd670',
  'bg-red-600': '#dc2626',
  'bg-green-600': '#16a34a',
  'bg-orange-600': '#ffd670',
  'bg-[#fca311]': '#fca311',
  'bg-[#1f2937]': '#1f2937',
  'bg-[#ffccd5]': '#ffccd5',
  'bg-[#8fd694]': '#8fd694',
  'bg-[#ffd670]': '#ffd670',
  'bg-[#8DBB37]': '#8DBB37',
  'bg-[#3d048c]': '#3d048c',
  'bg-[#FFCC00]': '#FFCC00',
  'bg-[#ED1C24]': '#ED1C24',
  'bg-[#ff6600]': '#ff6600',
  'border-white': '#ffffff',
  'border-black': '#000000',
  'border-red-500': '#ef4444',
  'border-green-500': '#22c55e',
  'border-orange-500': '#ffd670',
  'border-red-600': '#dc2626',
  'border-green-600': '#16a34a',
  'border-orange-600': '#ffd670',
  'border-[#fca311]': '#fca311',
  'border-[#1f2937]': '#1f2937',
  'border-[#ffccd5]': '#ffccd5',
  'border-[#8fd694]': '#8fd694',
  'border-[#ffd670]': '#ffd670',
  'border-[#8DBB37]': '#8DBB37',
  'border-[#3d048c]': '#3d048c',
  'border-[#FFCC00]': '#FFCC00',
  'border-[#ED1C24]': '#ED1C24',
  'border-[#ff6600]': '#ff6600',
  'border-t-red-500': '#ef4444',
  'border-t-white': '#ffffff',
  'border-t-green-500': '#22c55e',
  'border-t-orange-500': '#ffd670',
  'border-t-red-600': '#dc2626',
  'border-t-green-600': '#16a34a',
  'border-t-orange-600': '#ffd670',
  'border-t-[#fca311]': '#fca311',
  'border-t-[#1f2937]': '#1f2937',
  'border-t-[#ffccd5]': '#ffccd5',
  'border-t-[#8fd694]': '#8fd694',
  'border-t-[#ffd670]': '#ffd670',
  'border-t-[#8DBB37]': '#8DBB37',
  'border-t-[#3d048c]': '#3d048c',
  'border-t-[#FFCC00]': '#FFCC00',
  'border-t-[#ED1C24]': '#ED1C24',
  'border-t-[#ff6600]': '#ff6600',
};

function extractColor(colorClass: string, fallback = '#fca311'): string {
  return COLOR_MAP[colorClass] || fallback;
}

function extractTextColor(textColorClass: string): string {
  if (textColorClass === 'text-black') return 'black';
  if (textColorClass === 'text-gray-800') return '#1f2937';
  return 'white';
}

const SVG_ANTENNA = `<svg height="18px" width="18px" version="1.1" id="Layer_1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 511.999 511.999" xml:space="preserve" fill="#000000"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"> <circle style="fill:#CFF09E;" cx="256.004" cy="110.958" r="49.727"></circle> <g> <path style="fill:#507C5C;" d="M350.878,174.891c-2.544,0-5.119-0.682-7.443-2.115c-6.677-4.118-8.751-12.87-4.633-19.546 c7.816-12.674,11.948-27.291,11.948-42.27c0-23.122-9.952-45.172-27.305-60.494c-5.88-5.193-6.437-14.169-1.244-20.048 c5.191-5.88,14.168-6.436,20.048-1.246c23.456,20.713,36.908,50.523,36.908,81.788c0,20.25-5.593,40.023-16.176,57.181 C360.296,172.495,355.642,174.891,350.878,174.891z"></path> <path style="fill:#507C5C;" d="M161.116,174.886c-4.765,0-9.42-2.398-12.104-6.751c-10.579-17.158-16.171-36.928-16.171-57.174 c0-31.268,13.454-61.078,36.912-81.791c5.88-5.19,14.856-4.635,20.048,1.246c5.191,5.882,4.635,14.857-1.246,20.048 c-17.354,15.323-27.308,37.374-27.308,60.497c0,14.976,4.13,29.592,11.945,42.266c4.116,6.677,2.041,15.426-4.636,19.544 C166.233,174.203,163.658,174.886,161.116,174.886z"></path> <path style="fill:#507C5C;" d="M406.177,200.508c-2.544,0-5.119-0.682-7.443-2.115c-6.677-4.118-8.752-12.87-4.633-19.546 c11.715-18.997,17.908-40.902,17.908-63.348c0-34.648-14.912-67.686-40.912-90.646c-5.88-5.193-6.437-14.169-1.244-20.048 c5.193-5.882,14.168-6.436,20.048-1.246c32.104,28.35,50.516,69.151,50.516,111.941c0,27.715-7.654,54.776-22.136,78.259 C415.594,198.111,410.941,200.508,406.177,200.508z"></path> <path style="fill:#507C5C;" d="M105.816,200.498c-4.764,0-9.418-2.398-12.103-6.75c-14.478-23.48-22.131-50.538-22.131-78.249 c0-42.792,18.415-83.594,50.521-111.944c5.882-5.19,14.855-4.635,20.048,1.246c5.191,5.882,4.635,14.857-1.246,20.048 c-26.001,22.96-40.915,56.002-40.915,90.65c0,22.443,6.19,44.345,17.902,63.338c4.118,6.677,2.042,15.428-4.635,19.546 C110.934,199.815,108.359,200.498,105.816,200.498z"></path> </g> <polygon style="fill:#CFF09E;" points="357.03,363.751 256.216,415.225 417.443,497.792 "></polygon> <path style="fill:#507C5C;" d="M419.04,511.896c0.27-0.03,0.54-0.068,0.807-0.115c0.145-0.026,0.288-0.05,0.432-0.08 c0.284-0.058,0.565-0.126,0.847-0.203c0.116-0.031,0.234-0.058,0.351-0.091c0.391-0.116,0.777-0.246,1.158-0.395 c0.061-0.024,0.121-0.054,0.182-0.078c0.32-0.131,0.635-0.271,0.946-0.426c0.124-0.061,0.244-0.128,0.365-0.193 c0.249-0.132,0.493-0.271,0.734-0.419c0.126-0.078,0.251-0.156,0.376-0.239c0.243-0.159,0.479-0.328,0.713-0.503 c0.107-0.08,0.214-0.156,0.318-0.239c0.331-0.263,0.655-0.537,0.964-0.832c4.372-4.159,5.639-10.626,3.159-16.127l-60.413-134.042 c-0.001-0.003-0.003-0.004-0.004-0.007l-85.511-189.728c21-10.489,35.463-32.191,35.463-57.216c0-35.25-28.677-63.929-63.927-63.929 s-63.927,28.677-63.927,63.929c0,25.027,14.463,46.727,35.463,57.216L81.607,491.955c-0.014,0.031-0.023,0.063-0.037,0.094 c-0.115,0.26-0.212,0.527-0.31,0.793c-0.067,0.18-0.143,0.359-0.203,0.541c-0.067,0.206-0.116,0.415-0.173,0.624 c-0.068,0.244-0.145,0.489-0.199,0.734c-0.014,0.063-0.02,0.126-0.033,0.189c-0.22,1.064-0.307,2.132-0.281,3.193 c0.024,1.101,0.169,2.207,0.459,3.299c0.01,0.035,0.014,0.072,0.024,0.108c0.07,0.254,0.162,0.506,0.247,0.758 c0.064,0.193,0.121,0.388,0.193,0.578c0.072,0.187,0.16,0.371,0.241,0.555c0.109,0.251,0.214,0.504,0.337,0.749 c0.016,0.031,0.027,0.064,0.043,0.097c0.034,0.067,0.08,0.124,0.115,0.19c0.243,0.457,0.511,0.899,0.804,1.329 c0.082,0.119,0.16,0.241,0.246,0.358c0.344,0.473,0.712,0.93,1.115,1.361c0.055,0.06,0.118,0.112,0.175,0.17 c0.349,0.359,0.72,0.7,1.111,1.025c0.129,0.108,0.26,0.212,0.393,0.315c0.366,0.283,0.75,0.548,1.148,0.798 c0.102,0.064,0.2,0.136,0.305,0.197c0.447,0.264,0.909,0.51,1.393,0.729c0.045,0.021,0.094,0.034,0.139,0.054 c0.141,0.061,0.287,0.109,0.43,0.166c0.418,0.168,0.835,0.317,1.258,0.442c0.166,0.048,0.332,0.091,0.5,0.135 c0.437,0.112,0.876,0.203,1.318,0.271c0.142,0.023,0.284,0.05,0.426,0.068c0.587,0.074,1.172,0.122,1.756,0.122 c0.007,0,0.013-0.001,0.02-0.001l0,0c0.615,0,1.231-0.051,1.848-0.132c0.18-0.024,0.357-0.064,0.534-0.095 c0.435-0.074,0.868-0.165,1.298-0.281c0.212-0.058,0.419-0.124,0.628-0.19c0.379-0.122,0.756-0.261,1.129-0.416 c0.226-0.094,0.45-0.189,0.672-0.295c0.116-0.057,0.237-0.095,0.352-0.155L208.1,455.601c6.982-3.575,9.744-12.134,6.169-19.117 c-3.575-6.981-12.133-9.741-19.117-6.167l-70.992,36.355l37.762-83.783l87.802,44.966c0.006,0.003,0.011,0.007,0.017,0.01 l161.227,82.567c0.456,0.233,0.922,0.43,1.392,0.611c0.115,0.044,0.23,0.088,0.345,0.128c0.467,0.166,0.939,0.314,1.415,0.429 c0.043,0.01,0.084,0.016,0.126,0.026c0.446,0.102,0.893,0.179,1.344,0.237c0.119,0.016,0.239,0.031,0.358,0.044 c0.48,0.051,0.962,0.082,1.442,0.084c0.016,0,0.033,0.003,0.048,0.003c0.082,0,0.165-0.01,0.247-0.011 c0.308-0.004,0.616-0.018,0.925-0.043C418.754,511.93,418.897,511.911,419.04,511.896z M287.414,415.245l62.794-32.063l37.63,83.491 L287.414,415.245z M256,75.44c19.587,0,35.52,15.935,35.52,35.522c0,19.585-15.934,35.52-35.52,35.52s-35.52-15.935-35.52-35.52 C220.479,91.375,236.413,75.44,256,75.44z M255.673,174.881c0.109,0,0.216,0.009,0.325,0.009c0.109,0,0.216-0.007,0.325-0.009 l72.496,160.851l-85.679-45.436c-6.931-3.676-15.527-1.035-19.203,5.893c-3.674,6.931-1.037,15.529,5.893,19.205l93.529,49.599 l-67.137,34.28l-82.618-42.311L255.673,174.881z"></path> </g></svg>`;

const SVG_BATTERY = `<svg fill="#47a025" width="24px" height="24px" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" stroke="#47a025"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"><title>ionicons-v5-d</title><path d="M48,322.3V189.7A29.74,29.74,0,0,1,77.7,160H215.14l24.4-32H77.7A61.77,61.77,0,0,0,16,189.7V322.3A61.77,61.77,0,0,0,77.7,384h96.85a22.57,22.57,0,0,1,.26-7.32l.15-.75.21-.73,6.5-23.2H77.7A29.74,29.74,0,0,1,48,322.3Z"></path><path d="M386.3,128H287.66a22.69,22.69,0,0,1-.27,7.2l-.15.74-.21.73L280.49,160H386.3A29.74,29.74,0,0,1,416,189.7V322.3A29.74,29.74,0,0,1,386.3,352H247l-24.42,32H386.3A61.77,61.77,0,0,0,448,322.3V189.7A61.77,61.77,0,0,0,386.3,128Z"></path><path d="M162.65,294.16a24.37,24.37,0,0,1-21.56-13,25,25,0,0,1,1.42-25.83l.31-.46.33-.44L197.62,183H89.69a20,20,0,0,0-20,20V309a20,20,0,0,0,20,20h98.42l9.78-34.86Z"></path><path d="M276.07,280.89l27.07-35.49a5.2,5.2,0,0,0,.77-1.91,5,5,0,0,0,.08-.66,5,5,0,0,0-.08-1.29,5.11,5.11,0,0,0-.68-1.75,4.76,4.76,0,0,0-.78-.95,3.48,3.48,0,0,0-.48-.38,4,4,0,0,0-1.11-.55,4.28,4.28,0,0,0-1.31-.2H237.93l12.12-43.21L253.28,183l6.21-22.16L260,159l7.79-27.76h0a3.51,3.51,0,0,0,.05-.55c0-.06,0-.11,0-.16s0-.26-.05-.38,0-.09,0-.14a2.2,2.2,0,0,0-.17-.45h0a3.77,3.77,0,0,0-.26-.39l-.09-.1a2.73,2.73,0,0,0-.25-.23l-.1-.08a3.14,3.14,0,0,0-.39-.24h0a2,2,0,0,0-.41-.14l-.13,0-.33,0h-.13a2.3,2.3,0,0,0-.45,0h0a1.9,1.9,0,0,0-.42.15l-.13.07-.3.21-.11.1a2.4,2.4,0,0,0-.36.41h0l-18,23.63-13.14,17.22L222.77,183l-63.71,83.55a5.72,5.72,0,0,0-.44.8,4.78,4.78,0,0,0-.35,1.09,4.7,4.7,0,0,0-.08,1.29,4.86,4.86,0,0,0,2,3.71,4.74,4.74,0,0,0,.54.31,4.31,4.31,0,0,0,1.89.43h61.62L194.42,380.6a3.64,3.64,0,0,0,0,.56s0,.1,0,.15a2.32,2.32,0,0,0,.06.38.58.58,0,0,0,0,.14,2.2,2.2,0,0,0,.17.45h0a3.62,3.62,0,0,0,.26.38l.09.1.25.24a.39.39,0,0,1,.1.08,2.22,2.22,0,0,0,.39.23h0a2.83,2.83,0,0,0,.41.14l.13,0a1.86,1.86,0,0,0,.33,0h.13a2.32,2.32,0,0,0,.45-.06h0a2.05,2.05,0,0,0,.41-.16l.13-.07.3-.21.11-.09a2.4,2.4,0,0,0,.36-.41h0L221.82,352l17.53-23Z"></path><path d="M319.5,256.93l-.46.6L264.51,329h109.8a20,20,0,0,0,20-20V203a20,20,0,0,0-20-20H274.05l-9.74,34.73h35.24A24.35,24.35,0,0,1,321,230.5a25.21,25.21,0,0,1-1,25.79Z"></path><path d="M480,202.67a16,16,0,0,0-16,16v74.66a16,16,0,0,0,32,0V218.67A16,16,0,0,0,480,202.67Z"></path></g></svg>`;

const center = {
  lat: -9.22812,
  lng: -75.78894,
};

let PopupClass: (new (position: google.maps.LatLng, content: HTMLElement) => google.maps.OverlayView & { position: google.maps.LatLng; containerDiv: HTMLDivElement }) | null = null;

function getPopupClass() {
  if (PopupClass) return PopupClass;

  PopupClass = class Popup extends google.maps.OverlayView {
    position: google.maps.LatLng;
    containerDiv: HTMLDivElement;

    constructor(position: google.maps.LatLng, content: HTMLElement) {
      super();
      this.position = position;
      content.classList.add('popup-bubble');
      const bubbleAnchor = document.createElement('div');
      bubbleAnchor.appendChild(content);
      this.containerDiv = document.createElement('div');
      this.containerDiv.classList.add('popup-container');
      this.containerDiv.appendChild(bubbleAnchor);
      Popup.preventMapHitsAndGesturesFrom(this.containerDiv);
    }

    onAdd() {
      this.getPanes()!.floatPane.appendChild(this.containerDiv);
    }

    onRemove() {
      if (this.containerDiv.parentElement) {
        this.containerDiv.parentElement.removeChild(this.containerDiv);
      }
    }

    draw() {
      if (!this.getProjection() || !this.position || !this.containerDiv)
        return;
      const divPosition = this.getProjection().fromLatLngToDivPixel(
        this.position,
      )!;
      this.containerDiv.style.left = `${divPosition.x}px`;
      this.containerDiv.style.top = `${divPosition.y}px`;
      this.containerDiv.style.display = 'block';
    }
  } as any;

  return PopupClass!;
}

/** Kilometraje del popup (lastOdometerKM de DeviceList): "51,014" km, o "—" si no viene */
const formatOdometerKm = (km?: number | null) => {
  const n = Number(km);
  return Number.isFinite(n) && n > 0 ? Math.round(n).toLocaleString('es-PE') : '—';
};

/* ---------- Telemetría CAN (solo unidades con telemetria = true) ---------- */

/** Kilometraje del popup: para unidades con telemetría se usa el odómetro del tablero (io87) */
function kilometrajePopup(device: DeviceList): { km?: number; tablero: boolean } {
  if (tieneTelemetria(device)) {
    const t = leerTelemetria(device.attributes, device.ignition);
    if (t.odometroFuente === 'tablero') return { km: t.odometroKm, tablero: true };
  }
  return { km: device.lastOdometerKM, tablero: false };
}

/**
 * "Un solo popup abierto" (Configuración → Preferencias, guardado en este navegador):
 * antes de abrir el popup de una unidad se cierran los de las demás.
 */
function closeOtherDetailPopups(
  markers: Record<string, { popup2: { getMap(): unknown; setMap(m: null): void } }>,
  keepDeviceId: string,
  onClosed?: (deviceId: string) => void,
) {
  if (!isSinglePopupMode()) return;
  Object.entries(markers).forEach(([id, m]) => {
    if (id !== keepDeviceId && m.popup2.getMap()) {
      m.popup2.setMap(null);
      onClosed?.(id);
    }
  });
}

interface DeviceList {
  deviceId: string;
  lastValidLatitude: number;
  lastValidLongitude: number;
  lastValidSpeed: number;
  direccion: string;
  lastValidHeading: number;
  lastGPSTimestamp: number;
  lastOdometerKM: number;
  // Telemetría CAN (Teltonika): si es true, `attributes` trae los datos del equipo en formato Traccar
  telemetria?: boolean | number | null;
  // Ignición (contacto) de cualquier unidad: true / false / null = sin dato
  ignition?: boolean | null;
  attributes?: Record<string, unknown> | null;
  rutaact: string;
  servicio: string;
  // '1' = programado, '2' = en curso, null = sin servicio (solo usuario movilbus)
  servicioStatus?: string | null;
  ultimoServicio?: {
    conductor?: {
      apepate?: string;
    };
    numero?: string;
    empresa?: string;
    tipo?: string;
    fecha?: string;
  } | null;
}

// Servicio vigente por placa, de GET /api/DeviceList/ServiciosActuales/{usuario} (base DO).
interface ServicioActual {
  deviceId: string;
  codservicio?: string | null;
  status?: string | null;
  numero?: string | null;
  tipo?: string | null;
  empresa?: string | null;
  conductor?: string | null;
  // dd/MM/yyyy HH:mm
  fecha?: string | null;
}

// El polling de posiciones ya no trae el servicio (device.servicio en la base local queda
// desactualizado). Para movilbus se cruza por placa con los servicios de la base DO.
function aplicarServiciosActuales(
  devices: DeviceList[],
  servicios: Record<string, ServicioActual>,
): DeviceList[] {
  return devices.map((d) => {
    const s = servicios[d.deviceId.toLowerCase()];
    if (!s) {
      return { ...d, servicio: '', servicioStatus: null, ultimoServicio: null };
    }
    return {
      ...d,
      servicio: s.codservicio ?? '',
      servicioStatus: s.status ?? null,
      ultimoServicio: {
        conductor: { apepate: s.conductor ?? undefined },
        numero: s.numero ?? undefined,
        empresa: s.empresa ?? undefined,
        tipo: s.tipo ?? undefined,
        fecha: s.fecha ?? undefined,
      },
    };
  });
}

// Textos del servicio para el popup. Con ocultarSinAsignar (movilbus) no se muestra la fila
// de conductor cuando no hay conductor, en lugar de "Sin asignar".
function textosServicio(device: DeviceList, ocultarSinAsignar: boolean) {
  const u = device.ultimoServicio;
  if (!u) return { conductor: null, servicioCompleto: null, fecha: null };
  const conductorRaw = u.conductor?.apepate || '';
  const conductor = conductorRaw || (ocultarSinAsignar ? '' : 'Sin asignar');
  const numero = u.numero || '';
  const empresa = u.empresa || '';
  const tipo = u.tipo === 'I' ? 'INGRESO' : 'SALIDA';
  const servicioCompleto =
    numero && empresa ? `${numero} ${empresa} (${tipo})` : null;
  return {
    conductor: conductor || null,
    servicioCompleto,
    fecha: u.fecha || null,
  };
}

interface MarkerData {
  marker: google.maps.Marker;
  popup1: any;
  popup2: any;
  lastHeading?: number;
  lastSpeed?: number;
  rotAnimFrame?: number;
}

export default function RequestPage() {
  const openStreetView = useCallback((lat: number, lng: number) => {
    const userAgent = navigator.userAgent.toLowerCase();
    const isMobile = /iphone|ipad|ipod|android/.test(userAgent);

    if (isMobile) {
      const link = document.createElement('a');
      link.href = `https://www.google.com/maps?q=&layer=c&cbll=${lat},${lng}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      document.body.appendChild(link);
      link.click();

      setTimeout(() => {
        document.body.removeChild(link);
      }, 100);
    } else {
      const desktopUrl = `https://www.google.com/maps/@${lat},${lng},3a,75y,90t/data=!3m6!1e1!3m4!1s0:0!2e0!7i16384!8i8192`;
      window.open(desktopUrl, '_blank');
    }
  }, []);

  const { data: session, status } = useSession();
  const [deviceList, setDeviceList] = useState<DeviceList[]>([]);
  const [shareDeviceId, setShareDeviceId] = useState<string | null>(null);
  // Unidad cuya telemetría se muestra en el panel inferior
  const [telemetriaDeviceId, setTelemetriaDeviceId] = useState<string | null>(null);
  const markersDataRef = useRef<{ [key: string]: MarkerData }>({});
  const { isLoaded } = useGoogleMaps();
  const {
    mapRef,
    mapLoaded,
    onLoad: mapOnLoad,
    onUnmount: mapOnUnmount,
  } = useMapInstance();
  // Agrupar unidades cercanas (Configuración > Preferencias)
  const clustering = useMarkerClustering(mapRef, markersDataRef, mapLoaded);
  const [markersLoaded, setMarkersLoaded] = useState(false);
  const [followedDeviceId, setFollowedDeviceId] = useState<string | null>(null);
  const [isCameraMinimized, setIsCameraMinimized] = useState(false);
  // Visor fijado: no se cierra al cerrar el popup de la unidad. Es un modo: se mantiene
  // al cambiar de unidad o cerrar el visor, hasta que el usuario lo desactive.
  const [cameraPinned, setCameraPinned] = useState(false);
  const cameraPinnedRef = useRef(false);
  cameraPinnedRef.current = cameraPinned;
  /** Al cerrarse el popup de una unidad: si es la del visor y no está fijado, se cierra el visor */
  const onDetailPopupClosedRef = useRef<(deviceId: string) => void>(() => {});
  const followedDeviceIdRef = useRef<string | null>(null);
  followedDeviceIdRef.current = followedDeviceId;
  const followPreferenceRef = useRef<boolean>(true);
  useEffect(() => {
    followPreferenceRef.current = readFollowPreference();
  }, []);
  const updateCameraButtonStates = useCallback((activeId: string | null) => {
    // Se recorre el contenido de cada popup (no el documento): un popup cerrado no está en la
    // página y, si no se actualiza ahora, al reabrirlo mostraría la cámara como activa.
    const buttons = Object.values(markersDataRef.current).flatMap((m) =>
      Array.from(
        (m.popup2?.containerDiv as HTMLElement | undefined)?.querySelectorAll('.camera-track-btn') ?? [],
      ),
    );
    buttons.forEach((btn) => {
      const btnDeviceId = btn.getAttribute('data-device-id');
      const isFollowed = btnDeviceId === activeId;
      const btnEl = btn as HTMLElement;
      btnEl.classList.toggle('pv2-cam-btn-active', isFollowed);
      btnEl.title = isFollowed
        ? 'Desactivar cámara fija'
        : 'Fijar cámara en este vehículo';
      btnEl.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
          <circle cx="12" cy="13" r="3"/>
        </svg>
      `;
    });
  }, []);

  // Al elegir una unidad (mapa o lista), el panel de telemetría se abre solo si ella tiene
  // telemetría; si no, se oculta para no mostrar los datos de la anterior
  const deviceListRef = useRef<DeviceList[]>([]);
  deviceListRef.current = deviceList;
  const sincronizarPanelTelemetria = useCallback((deviceId: string) => {
    const unidad = deviceListRef.current.find((d) => d.deviceId === deviceId);
    setTelemetriaDeviceId(unidad && tieneTelemetria(unidad) ? deviceId : null);
  }, []);

  /**
   * Al elegir una unidad (marcador o lista), qué pasa con el visor de cámara:
   * - Con "Seguir unidad seleccionada" activada, o con el visor abierto y fijado: pasa a esa unidad.
   * - Sin ella: el visor que se abrió con el botón de cámara se cierra al elegir OTRA unidad.
   */
  const syncCameraWithSelection = useCallback(
    (deviceId: string) => {
      const current = followedDeviceIdRef.current;
      const keep =
        followPreferenceRef.current ||
        current === deviceId ||
        (current !== null && cameraPinnedRef.current);
      const next = keep ? deviceId : null;
      followedDeviceIdRef.current = next;
      setFollowedDeviceId(next);
      updateCameraButtonStates(next);
    },
    [updateCameraButtonStates],
  );

  onDetailPopupClosedRef.current = (deviceId: string) => {
    if (followedDeviceIdRef.current !== deviceId) return;
    // Con telemetría no hay visor flotante que fijar: el fijado no aplica
    const unidad = deviceList.find((d) => d.deviceId === deviceId);
    if (cameraPinnedRef.current && !(unidad && tieneTelemetria(unidad))) return;
    followedDeviceIdRef.current = null;
    setFollowedDeviceId(null);
    updateCameraButtonStates(null);
  };


  const clickListenerAttached = useRef<boolean>(false);
  const alertTimeouts = useRef<{ [key: string]: NodeJS.Timeout }>({});

  /** Corta el sonido del aviso de velocidad de una unidad, o el de todas si no se indica. */
  const stopSpeedAlert = useCallback((deviceId?: string) => {
    const ids = deviceId ? [deviceId] : Object.keys(activeAlerts.current);
    ids.forEach((id) => stopLoopingAlertSound(overspeedAlertId(id)));
  }, []);

  useEffect(() => {
    const handleSettingsUpdate = (e: any) => {
      const detail = e.detail;
      if (detail?.key === 'alerts') {
        const alerts = detail.value;
        const isQuiet = alerts?.quietHours && isCurrentlyQuietHours(alerts.quietHours);
        if (alerts?.muteAll || isQuiet) {
          stopSpeedAlert();
        }
      } else if (detail?.key === 'icons') {
        if (typeof window !== 'undefined' && window.google?.maps) {
          Object.entries(markersDataRef.current).forEach(([deviceId, data]) => {
            if (data.rotAnimFrame) {
              cancelAnimationFrame(data.rotAnimFrame);
              data.rotAnimFrame = undefined;
            }
            const spec = resolveVehicleMarkerSpec(data.lastHeading ?? 0, deviceId, {
              isMoving: (data.lastSpeed ?? 0) >= 1,
            });
            let icon = iconCache.current[spec.cacheKey];
            if (!icon) {
              icon = {
                url: spec.url,
                scaledSize: new google.maps.Size(spec.size[0], spec.size[1]),
                ...(spec.anchor
                  ? { anchor: new google.maps.Point(spec.anchor[0], spec.anchor[1]) }
                  : {}),
              };
              iconCache.current[spec.cacheKey] = icon;
            }
            data.marker.setIcon(icon);
          });
        }
      } else if (detail?.key === 'preferences') {
        const prefs = detail.value;
        // El tipo de mapa lo aplica MapFloatingControls
        if (typeof prefs?.followSelectedUnit === 'boolean') {
          followPreferenceRef.current = prefs.followSelectedUnit;
          if (!prefs.followSelectedUnit) {
            followedDeviceIdRef.current = null;
            setFollowedDeviceId(null);
            updateCameraButtonStates(null);
          }
        }
      }
    };
    window.addEventListener('trackvel:settings-updated', handleSettingsUpdate);
    return () =>
      window.removeEventListener('trackvel:settings-updated', handleSettingsUpdate);
  }, [stopSpeedAlert, mapRef, updateCameraButtonStates]);

  const { baseUrl } = useApi();

  const [filteredIdsFromSidebar, setFilteredIdsFromSidebar] = useState<
    string[] | null
  >(null);

  // Servicios vigentes por placa (minúscula), se refrescan aparte de las posiciones
  const serviciosRef = useRef<Record<string, ServicioActual>>({});

  const activeAlerts = useRef<{ [key: string]: boolean }>({});
  const alertCooldowns = useRef<{ [key: string]: number }>({});

  const iconCache = useRef<{ [key: string]: google.maps.Icon }>({});
  const globalClockIntervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const fontId = 'pv2-popup-fonts';
    if (document.getElementById(fontId)) return;
    const link = document.createElement('link');
    link.id = fontId;
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    globalClockIntervalRef.current = setInterval(() => {
      const now = new Date();
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const seconds = String(now.getSeconds()).padStart(2, '0');
      const text = `${day}/${month}/${year} · ${hours}:${minutes}:${seconds}`;

      const elements = document.querySelectorAll('[id^="fecha-"]');
      elements.forEach((el) => {
        el.textContent = text;
      });
    }, 1000);

    return () => {
      if (globalClockIntervalRef.current) {
        clearInterval(globalClockIntervalRef.current);
        globalClockIntervalRef.current = null;
      }
    };
  }, []);

  const handleMapLoad = useCallback(
    (map: google.maps.Map) => {
      mapOnLoad(map);
      setMarkersLoaded(false);
    },
    [mapOnLoad],
  );

  const insertarAlertaVelocidad = async (
    baseUrl: string,
    device: DeviceList,
    username: string,
  ): Promise<boolean> => {
    try {
      const fecha = new Date(device.lastGPSTimestamp * 1000);
      const day = String(fecha.getDate()).padStart(2, '0');
      const month = String(fecha.getMonth() + 1).padStart(2, '0');
      const year = fecha.getFullYear();
      const hours = String(fecha.getHours()).padStart(2, '0');
      const minutes = String(fecha.getMinutes()).padStart(2, '0');

      const datetimeFormatted = `${day}/${month}/${year} ${hours}:${minutes}`;

      const response = await fetch(
        `${baseUrl}/api/Preplan/InsertarAlertaVelocidad`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            usuario: username,
            deviceID: device.deviceId,
            datetime: datetimeFormatted,
            latitude: device.lastValidLatitude.toString(),
            longitude: device.lastValidLongitude.toString(),
            speed: device.lastValidSpeed.toString(),
            direccion: device.direccion,
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`Error ${response.status}: ${response.statusText}`);
      }

      return true;
    } catch (error) {
      console.error('Error guardando alerta de velocidad:', error);
      return false;
    }
  };

  // Servicios vigentes (base DO) cada 30 s, solo para movilbus. Cambian mucho menos que las
  // posiciones, por eso van en su propio polling y no dentro del de 8 s.
  useEffect(() => {
    const username = session?.user?.username;
    if (username !== 'movilbus' || !baseUrl) return;

    let isComponentMounted = true;
    let intervalId: NodeJS.Timeout | null = null;

    const fetchServicios = async () => {
      try {
        const response = await fetch(
          `${baseUrl}/api/DeviceList/ServiciosActuales/${username}`,
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-cache',
              Pragma: 'no-cache',
            },
          },
        );
        if (!response.ok) {
          throw new Error(`Error ${response.status}: ${response.statusText}`);
        }
        const data: ServicioActual[] = await response.json();
        if (!isComponentMounted) return;

        const mapa: Record<string, ServicioActual> = {};
        for (const s of data) mapa[s.deviceId.toLowerCase()] = s;
        serviciosRef.current = mapa;
        setDeviceList((prev) => aplicarServiciosActuales(prev, mapa));
      } catch (error) {
        console.error('Error obteniendo servicios actuales:', error);
      }
    };

    const handleVisibility = () => {
      if (!isComponentMounted) return;
      if (document.visibilityState === 'visible') {
        fetchServicios();
        if (!intervalId) intervalId = setInterval(fetchServicios, 30000);
      } else if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    fetchServicios();
    intervalId = setInterval(fetchServicios, 30000);

    return () => {
      isComponentMounted = false;
      if (intervalId) clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [session?.user?.username, baseUrl]);

  useEffect(() => {
    let isComponentMounted = true;
    let intervalId: NodeJS.Timeout | null = null;

    const fetchDeviceData = async () => {
      if (!isComponentMounted || !session?.user?.username || !baseUrl) {
        return;
      }

      try {
        const username = session.user.username;
        const apiUrl = `${baseUrl}/api/DeviceList/${username}`;

        const response = await fetch(apiUrl, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache',
            Pragma: 'no-cache',
          },
        });

        if (!response.ok) {
          throw new Error(`Error ${response.status}: ${response.statusText}`);
        }

        const data = await response.json();
        if (!isComponentMounted) return;

        // Unidades con telemetría (telemetria = 1): velocidad del CAN (io81), más precisa que la del GPS.
        // Se aplica aquí para que popup, lista, marcador, alertas de exceso y panel usen la misma.
        const datos: DeviceList[] = (data.datosDevice ?? []).map((d: DeviceList) => conVelocidadCan(d));
        setMarkersLoaded(true);
        setDeviceList(
          username === 'movilbus'
            ? aplicarServiciosActuales(datos, serviciosRef.current)
            : datos,
        );

        // Centrado suave en la unidad seguida (cámara fija) solo si la preferencia está activa
        if (
          followPreferenceRef.current &&
          followedDeviceIdRef.current &&
          mapRef.current
        ) {
          const followed = datos.find(
            (d: DeviceList) => d.deviceId === followedDeviceIdRef.current,
          );
          if (followed) {
            mapRef.current.panTo({
              lat: followed.lastValidLatitude,
              lng: followed.lastValidLongitude,
            });
          }
        }

        for (const device of datos) {
          const deviceKey = device.deviceId;
          const speedLimit = getSpeedLimitForUnit(device.deviceId);

          // 1. Alerta de exceso de velocidad según límite configurado (general o por tipo)
          if (device.lastValidSpeed >= speedLimit) {
            if (
              !activeAlerts.current[deviceKey] &&
              !alertTimeouts.current[deviceKey]
            ) {
              activeAlerts.current[deviceKey] = true;
              
              if (session?.user?.username) {
                await insertarAlertaVelocidad(
                  baseUrl,
                  device,
                  session.user.username,
                );
              }

              // Un solo aviso por unidad: el servidor también puede mandarlo por SignalR
              const alertCfg = getAlertSoundConfig('deviceOverspeed');
              const plate = device.deviceId.toUpperCase();
              const firstNotice =
                alertCfg.enabled &&
                claimOnce(`overspeed|${plate}`, OVERSPEED_NOTIFY_WINDOW_MS);

              // Con la alerta desactivada en Configuración no hay aviso en pantalla
              if (firstNotice) {
                const peruTime = new Date(
                  device.lastGPSTimestamp * 1000,
                ).toLocaleTimeString('es-PE', { timeZone: 'America/Lima' });

                // Mismo aviso (color, posición y sonido) que las alertas en tiempo real
                notifyAlert({
                  id: overspeedAlertId(deviceKey),
                  eventKey: 'deviceOverspeed',
                  title: `${plate} · Exceso de velocidad`,
                  description: `Hora: ${peruTime} · ${Math.round(device.lastValidSpeed)} km/h (límite ${speedLimit} km/h)`,
                  severity: 'warning',
                  onOk: () => {
                    activeAlerts.current[deviceKey] = false;

                    alertTimeouts.current[deviceKey] = setTimeout(() => {
                      delete alertTimeouts.current[deviceKey];
                    }, 300000);
                  },
                });
              } else {
                alertTimeouts.current[deviceKey] = setTimeout(() => {
                  delete alertTimeouts.current[deviceKey];
                }, 300000);
              }
            }
          } else {
            if (activeAlerts.current[deviceKey]) {
              activeAlerts.current[deviceKey] = false;
              stopSpeedAlert(deviceKey);
            }

            if (alertTimeouts.current[deviceKey]) {
              clearTimeout(alertTimeouts.current[deviceKey]);
              delete alertTimeouts.current[deviceKey];
            }
          }


        }
      } catch (error) {
        console.error('Error obteniendo datos de devices:', error);
      }
    };

    const handleVisibilityChange = () => {
      if (!isComponentMounted) return;

      if (document.visibilityState === 'visible') {
        fetchDeviceData();

        if (!intervalId) {
          intervalId = setInterval(fetchDeviceData, 8000);
        }
      } else {
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    fetchDeviceData();
    intervalId = setInterval(fetchDeviceData, 8000);

    // Cleanup
    return () => {
      isComponentMounted = false;

      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }

      document.removeEventListener('visibilitychange', handleVisibilityChange);

      activeAlerts.current = {};
      alertCooldowns.current = {};

      Object.values(alertTimeouts.current).forEach((timeout) => {
        clearTimeout(timeout);
      });
      alertTimeouts.current = {};
      stopSpeedAlert();
    };
  }, [session?.user?.username, baseUrl, stopSpeedAlert]);

  const getDireccion = useCallback((heading: number): string => {
    const directions = [
      [0, 22.5, 'Norte'],
      [22.51, 67.5, 'Noreste'],
      [67.51, 112.5, 'Este'],
      [112.51, 157.5, 'Sureste'],
      [157.51, 202.5, 'Sur'],
      [202.51, 247.5, 'Suroeste'],
      [247.51, 292.5, 'Oeste'],
      [292.51, 337.5, 'Noroeste'],
      [337.51, 360.0, 'Norte'],
    ] as const;

    const direction = directions.find(
      ([min, max]) => heading >= min && heading <= max,
    );
    return direction ? direction[2] : 'Desconocido';
  }, []);

  const getMarkerIcon = useCallback(
    (heading: number, deviceId?: string, isMoving?: boolean) => {
      if (typeof window === 'undefined' || !window.google?.maps) return null;

      const spec = resolveVehicleMarkerSpec(heading, deviceId, { isMoving });

      if (iconCache.current[spec.cacheKey]) {
        return iconCache.current[spec.cacheKey];
      }

      const icon: google.maps.Icon = {
        url: spec.url,
        scaledSize: new google.maps.Size(spec.size[0], spec.size[1]),
        ...(spec.anchor
          ? { anchor: new google.maps.Point(spec.anchor[0], spec.anchor[1]) }
          : {}),
      };

      iconCache.current[spec.cacheKey] = icon;
      return icon;
    },
    [],
  );

  const getEstado = useCallback(
    (speed: number) => (speed < 10 ? 'Estacionado' : 'Movimiento'),
    [],
  );

  const getColorScheme = useCallback(
    (device: DeviceList) => {
      const isMovilbusUser = session?.user?.username === 'movilbus';
      const isCgacelaUser = session?.user?.username === 'cgacela';

      // Lógica específica para usuario cgacela
      if (isCgacelaUser) {
        const hasUltimoServicio = device.ultimoServicio !== null;

        if (hasUltimoServicio) {
          const empresa = device.ultimoServicio?.empresa?.toUpperCase() || '';
          let bgColor, borderColor, triangleColor;

          switch (empresa) {
            case 'TALMA':
              bgColor = 'bg-[#8DBB37]';
              borderColor = 'border-[#8DBB37]';
              triangleColor = 'border-t-[#8DBB37]';
              break;
            case 'LATAM':
              bgColor = 'bg-[#3d048c]';
              borderColor = 'border-[#3d048c]';
              triangleColor = 'border-t-[#3d048c]';
              break;
            case 'DHL':
              bgColor = 'bg-[#FFCC00]';
              borderColor = 'border-[#FFCC00]';
              triangleColor = 'border-t-[#FFCC00]';
              break;
            case 'TERPEL':
              bgColor = 'bg-[#ED1C24]';
              borderColor = 'border-[#ED1C24]';
              triangleColor = 'border-t-[#ED1C24]';
              break;
            default:
              // Color naranja para empresa desconocida
              bgColor = 'bg-[#ff6600]';
              borderColor = 'border-[#ff6600]';
              triangleColor = 'border-t-[#ff6600]';
          }

          // Determinar color de texto basado en el fondo
          const textColor =
            empresa === 'DHL' || empresa === 'TALMA'
              ? 'text-black'
              : 'text-white';
          const closeButtonColor =
            empresa === 'DHL' || empresa === 'TALMA'
              ? 'text-black hover:text-gray-600'
              : 'text-white hover:text-gray-300';
          const linkColor =
            empresa === 'DHL' || empresa === 'TALMA'
              ? 'text-blue-600 hover:text-blue-800'
              : 'text-blue-300 hover:text-blue-100';

          return {
            popup1: {
              bgColor,
              textColor,
              borderColor,
              triangleColor,
            },
            popup2: {
              bgColor,
              textColor,
              borderColor,
              closeButtonColor,
              linkColor,
            },
          };
        } else {
          // Blanco cuando no tiene ultimoServicio
          return {
            popup1: {
              bgColor: 'bg-white',
              textColor: 'text-black',
              borderColor: 'border-black',
              triangleColor: 'border-t-white',
            },
            popup2: {
              bgColor: 'bg-white',
              textColor: 'text-black',
              borderColor: 'border-black',
              closeButtonColor: 'text-black hover:text-gray-600',
              linkColor: 'text-blue-600 hover:text-blue-800',
            },
          };
        }
      }

      if (!isMovilbusUser) {
        return {
          popup1: {
            bgColor: 'bg-[#fca311]',
            textColor: 'text-gray-800',
            borderColor: 'border-[#fca311]',
            triangleColor: 'border-t-[#fca311]',
          },
          popup2: {
            bgColor: 'bg-[#1f2937]',
            textColor: 'text-white',
            borderColor: 'border-black',
            closeButtonColor: 'text-white hover:text-gray-300',
            linkColor: 'text-blue-300 hover:text-blue-100',
          },
        };
      }

      // Azul celeste = servicio programado (status 1), verde = servicio iniciado (status 2),
      // amarillo = unidad libre (sin servicio o finalizado). Texto oscuro en los tres por contraste.
      const colorBase =
        device.servicioStatus === '2'
          ? 'green-400'
          : device.servicioStatus === '1'
            ? 'sky-300'
            : 'yellow-400';

      return {
        popup1: {
          bgColor: `bg-${colorBase}`,
          textColor: 'text-black',
          borderColor: `border-${colorBase}`,
          triangleColor: `border-t-${colorBase}`,
        },
        popup2: {
          bgColor: `bg-${colorBase}`,
          textColor: 'text-black',
          borderColor: `border-${colorBase}`,
          closeButtonColor: 'text-black hover:text-gray-600',
          linkColor: 'text-blue-800 hover:text-blue-900',
        },
      };
    },
    [session?.user?.username],
  );

  const updateMarkersAndPopups = useCallback(
    (map: google.maps.Map) => {
      if (!map) return;

      const filteredDeviceList = filteredIdsFromSidebar
        ? deviceList.filter((device) =>
            filteredIdsFromSidebar.includes(device.deviceId),
          )
        : deviceList;

      if (filteredIdsFromSidebar) {
        Object.keys(markersDataRef.current).forEach((deviceId) => {
          if (!filteredIdsFromSidebar.includes(deviceId)) {
            const markerData = markersDataRef.current[deviceId];
            clustering.removeMarker(markerData.marker);
            markerData.marker.setMap(null);
            markerData.popup1.setMap(null);
            markerData.popup2.setMap(null);

            const content1 = document.querySelector(`#content-${deviceId}`);
            const content2 = document.querySelector(`#content2-${deviceId}`);
            content1?.remove();
            content2?.remove();

            delete markersDataRef.current[deviceId];
          }
        });
      }


      filteredDeviceList.forEach((device) => {
        const position = new google.maps.LatLng(
          device.lastValidLatitude,
          device.lastValidLongitude,
        );

        const existingMarkerData = markersDataRef.current[device.deviceId];

        if (existingMarkerData) {

          if (!existingMarkerData.marker.getPosition()?.equals(position)) {
            existingMarkerData.marker.setPosition(position);
            existingMarkerData.popup1.position = position;
            existingMarkerData.popup2.position = position;
          }

          const isMoving = device.lastValidSpeed >= 1;
          const prevHeading = existingMarkerData.lastHeading;
          const nextHeading = device.lastValidHeading;
          existingMarkerData.lastHeading = nextHeading;
          existingMarkerData.lastSpeed = device.lastValidSpeed;

          const targetSpec = resolveVehicleMarkerSpec(nextHeading, device.deviceId, { isMoving });
          const angleDiff =
            prevHeading !== undefined
              ? ((((nextHeading - prevHeading) % 360) + 540) % 360) - 180
              : 0;

          // Todos los tipos son SVG 360°: el giro se anima de forma suave
          if (Math.abs(angleDiff) >= 3) {
            if (existingMarkerData.rotAnimFrame) {
              cancelAnimationFrame(existingMarkerData.rotAnimFrame);
            }
            const startAngle = prevHeading!;
            const startTime = performance.now();
            const duration = 360;
            const step = (now: number) => {
              const t = Math.min(1, (now - startTime) / duration);
              const eased = 1 - Math.pow(1 - t, 3);
              const currentAngle = startAngle + angleDiff * eased;
              const frameIcon = getMarkerIcon(currentAngle, device.deviceId, isMoving);
              if (frameIcon) existingMarkerData.marker.setIcon(frameIcon);
              if (t < 1) {
                existingMarkerData.rotAnimFrame = requestAnimationFrame(step);
              } else {
                existingMarkerData.rotAnimFrame = undefined;
              }
            };
            existingMarkerData.rotAnimFrame = requestAnimationFrame(step);
          } else {
            const newIcon = getMarkerIcon(nextHeading, device.deviceId, isMoving);
            if (newIcon && existingMarkerData.marker.getIcon() !== newIcon) {
              existingMarkerData.marker.setIcon(newIcon);
            }
          }


          updatePopupContent(device, existingMarkerData);
        } else {

          createNewMarker(device, position, map);
        }
      });

      // Reagrupar con las posiciones nuevas (solo si el agrupamiento está activo)
      clustering.refresh();
    },
    [
      deviceList,
      filteredIdsFromSidebar,
      getMarkerIcon,
      getEstado,
      getDireccion,
      clustering,
    ],
  );

  const getOptimizedPopupContent = useCallback(
    (device: DeviceList) => {
      const fechaActualHoy = new Date();
      const day = String(fechaActualHoy.getDate()).padStart(2, '0');
      const month = String(fechaActualHoy.getMonth() + 1).padStart(2, '0');
      const year = fechaActualHoy.getFullYear();
      const hours = String(fechaActualHoy.getHours()).padStart(2, '0');
      const minutes = String(fechaActualHoy.getMinutes()).padStart(2, '0');
      const seconds = String(fechaActualHoy.getSeconds()).padStart(2, '0');

      const colorScheme = getColorScheme(device);

      const textos = textosServicio(
        device,
        session?.user?.username === 'movilbus',
      );
      const conductor = textos.conductor ? sanitize(textos.conductor) : null;
      const servicioCompleto = textos.servicioCompleto
        ? sanitize(textos.servicioCompleto)
        : null;
      const fechaServicio = textos.fecha ? sanitize(textos.fecha) : null;

      const safeDeviceId = sanitize(device.deviceId);
      const safeDireccion = sanitize(device.direccion);
      const isFollowed = device.deviceId === followedDeviceIdRef.current;
      const km = kilometrajePopup(device);

      return `
            <div class="${colorScheme.popup2.bgColor} ${colorScheme.popup2.textColor} pv2-popup border ${colorScheme.popup2.borderColor}" id="content2-${safeDeviceId}" style="--pv2-tint: ${extractColor(colorScheme.popup2.bgColor, '#1f2937')};">
              <div class="pv2-card">
                <div class="pv2-header">
                  <button id="close-btn-${safeDeviceId}" class="pv2-close-btn">X</button>
                  <span class="pv2-plate">${safeDeviceId.toUpperCase()}</span>
                  <div class="pv2-online">
                    <span class="pv2-online-dot-wrap">
                      <span class="pv2-online-halo"></span>
                      <span class="pv2-online-dot"></span>
                    </span>
                    <span class="pv2-online-text">Online</span>
                  </div>
                  ${tieneTelemetria(device) ? '' : `
                  <span class="pv2-divider"></span>
                  <button
                    type="button"
                    id="camera-btn-${safeDeviceId}"
                    class="camera-track-btn pv2-cam-btn${isFollowed ? ' pv2-cam-btn-active' : ''}"
                    data-device-id="${safeDeviceId}"
                    title="${isFollowed ? 'Desactivar cámara fija' : 'Fijar cámara en este vehículo'}"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/>
                      <circle cx="12" cy="13" r="3"/>
                    </svg>
                  </button>`}
                </div>

                <div class="pv2-body">
                  ${conductor || servicioCompleto || fechaServicio ? `
                  <div class="pv2-meta">
                    ${conductor ? `<p class="pv2-meta-row"><span class="pv2-meta-label">Conductor</span><span class="pv2-meta-value conductor-value">${conductor}</span></p>` : ''}
                    ${servicioCompleto ? `<p class="pv2-meta-row"><span class="pv2-meta-label">Servicio Actual</span><span class="pv2-meta-value servicio-value">${servicioCompleto}</span></p>` : ''}
                    ${fechaServicio ? `<p class="pv2-meta-row"><span class="pv2-meta-label">Fecha y hora</span><span class="pv2-meta-value fecha-servicio-value">${fechaServicio}</span></p>` : ''}
                  </div>` : ''}

                  <div class="pv2-stats">
                    <div class="pv2-stat">
                      <span class="pv2-stat-label">Velocidad</span>
                      <span class="pv2-stat-value"><span class="speed-value">${Math.round(device.lastValidSpeed)}</span><span class="pv2-stat-unit">km/h</span></span>
                    </div>
                    <div class="pv2-stat">
                      <span class="pv2-stat-label">Estado</span>
                      <span class="pv2-stat-value state-value">${getEstado(device.lastValidSpeed)}</span>
                    </div>
                    <div class="pv2-stat"${km.tablero ? ' title="Odómetro del tablero del vehículo (CAN)"' : ''}>
                      <span class="pv2-stat-label">Kilometraje</span>
                      <span class="pv2-stat-value"><span class="odometer-value">${formatOdometerKm(km.km)}</span><span class="pv2-stat-unit">km</span></span>
                    </div>
                  </div>


                  <div class="pv2-report">
                    <span class="pv2-report-heading">Último reporte</span>
                    <div class="pv2-report-row">
                      <span class="pv2-report-label">Fecha</span>
                      <span class="pv2-report-value" id="fecha-${safeDeviceId}">${day}/${month}/${year} · ${hours}:${minutes}:${seconds}</span>
                    </div>
                    <div class="pv2-report-row">
                      <span class="pv2-report-label">Dirección</span>
                      <span class="pv2-report-value direction-value">${getDireccion(device.lastValidHeading)}</span>
                    </div>
                    <div class="pv2-report-row">
                      <span class="pv2-report-label">Ubicación</span>
                      <span class="pv2-report-value location-value">${safeDireccion}</span>
                    </div>
                  </div>

                  <div class="pv2-actions">
                    <a href="" class="follow-link pv2-btn-primary" data-device-id="${device.deviceId}">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"/>
                        <path d="m21 21-4.35-4.35"/>
                      </svg>
                      <span>Seguir unidad</span>
                    </a>

                    <a href="" class="street-view-link pv2-btn-icon" title="Vista 3D" data-lat="${device.lastValidLatitude}" data-lng="${device.lastValidLongitude}">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.73Z"/>
                        <path d="m3.3 7 8.7 5 8.7-5"/>
                        <path d="M12 22V12"/>
                      </svg>
                    </a>


                    <a href="" class="share-link pv2-btn-icon" title="Compartir" data-device-id="${safeDeviceId}">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="18" cy="5" r="3"/>
                        <circle cx="6" cy="12" r="3"/>
                        <circle cx="18" cy="19" r="3"/>
                        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                      </svg>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          `;
    },
    [getEstado, getDireccion, getColorScheme, session?.user?.username],
  );



  const createNewMarker = useCallback(
    (
      device: DeviceList,
      position: google.maps.LatLng,
      map: google.maps.Map,
    ) => {
      const colorScheme = getColorScheme(device);

      const popup1BgColor = extractColor(colorScheme.popup1.bgColor);
      const popup1BorderColor = extractColor(colorScheme.popup1.borderColor);
      const popup1TextColor = extractTextColor(colorScheme.popup1.textColor);
      const triangleColor = extractColor(colorScheme.popup1.triangleColor);

      const safeId = sanitize(device.deviceId);

      const content1 = document.createElement('div');
      content1.id = `content-${safeId}`;
      content1.innerHTML = `
          <div class="relative flex flex-col items-center mt-4">
            <div id="content" style="background-color: ${popup1BgColor}; color: ${popup1TextColor}; border-color: ${popup1BorderColor};" class="px-2 py-1.5 border">
              ${safeId.toUpperCase()}
            </div>
            <div id="triangle-${safeId}" class="w-0 h-0 border-l-8 border-r-8 border-t-8 border-l-transparent border-r-transparent" style="border-top-color: ${triangleColor} !important;"></div>
          </div>
        `;

      const content2 = document.createElement('div');
      content2.innerHTML = getOptimizedPopupContent(device);
      content2.style.padding = '0';
      content2.style.overflow = 'visible';

      const popup2Element = content2.firstElementChild as HTMLElement;
      if (popup2Element) {
        popup2Element.style.backgroundColor = extractColor(colorScheme.popup2.bgColor, '#1f2937');
        popup2Element.style.borderColor = extractColor(colorScheme.popup2.borderColor, '#1f2937');
        popup2Element.style.color = extractTextColor(colorScheme.popup2.textColor);
      }

      const Popup = getPopupClass();
      const popup1 = new Popup(position, content1);
      const popup2 = new Popup(position, content2);
      const showPlates = (() => {
        try {
          return loadSettings(getCurrentUser()).preferences?.showPlateLabels !== false;
        } catch {
          return true;
        }
      })();

      if (showPlates) {
        popup1.setMap(map);
      }
      popup2.setMap(null);

      const icon = getMarkerIcon(
        device.lastValidHeading,
        device.deviceId,
        device.lastValidSpeed >= 1,
      );
      const marker = new google.maps.Marker({
        position,
        map,
        icon: icon || undefined,
      });

      marker.addListener('click', () => {
        if (showPlates) {
          popup1.setMap(map);
        }
        const willOpen = !popup2.getMap();
        if (willOpen) {
          closeOtherDetailPopups(markersDataRef.current, device.deviceId, (id) => onDetailPopupClosedRef.current(id));
          popup2.setMap(map);
          sincronizarPanelTelemetria(device.deviceId);
          syncCameraWithSelection(device.deviceId);
        } else {
          popup2.setMap(null);
          onDetailPopupClosedRef.current(device.deviceId);
        }
      });

      const closeButton = content2.querySelector(
        `#close-btn-${device.deviceId}`,
      );
      if (closeButton) {
        closeButton.addEventListener('click', () => {
          popup2.setMap(null);
          onDetailPopupClosedRef.current(device.deviceId);
        });
      }

      markersDataRef.current[device.deviceId] = {
        marker,
        popup1,
        popup2,
        lastHeading: device.lastValidHeading,
        lastSpeed: device.lastValidSpeed,
      };

      // Si "Agrupar unidades cercanas" está activo, el agrupador decide su visibilidad
      clustering.addMarker(marker);
    },
    [
      getMarkerIcon,
      getEstado,
      getDireccion,
      getColorScheme,
      getOptimizedPopupContent,
      updateCameraButtonStates,
      clustering,
      syncCameraWithSelection,
    ],
  );

  const updatePopupContent = useCallback(
    (device: DeviceList, markerData: MarkerData) => {
      const colorScheme = getColorScheme(device);
      const isMovilbusUser = session?.user?.username === 'movilbus';

      // Un popup cerrado (setMap(null)) no está en el documento: buscar dentro de su propio
      // contenedor para que se mantenga actualizado y, al abrirlo, ya tenga el color correcto.
      const buscar = (popup: any, selector: string) =>
        (popup?.containerDiv?.querySelector(selector) ??
          document.querySelector(selector)) as HTMLElement | null;

      const popup1Element = buscar(
        markerData.popup1,
        `#content-${device.deviceId}`,
      );

      if (popup1Element) {
        const contentDiv = popup1Element.querySelector(
          '#content',
        ) as HTMLElement;
        const triangleDiv = buscar(
          markerData.popup1,
          `#triangle-${device.deviceId}`,
        );

        if (contentDiv) {
          const bgColor = extractColor(colorScheme.popup1.bgColor);
          const borderColor = extractColor(colorScheme.popup1.borderColor);

          contentDiv.style.setProperty('background-color', bgColor, 'important');
          contentDiv.style.setProperty('border-color', borderColor, 'important');

          contentDiv.style.color = extractTextColor(colorScheme.popup1.textColor);
        }

        if (triangleDiv) {
          const triangleColor = extractColor(colorScheme.popup1.bgColor);
          triangleDiv.style.setProperty(
            'border-top-color',
            triangleColor,
            'important',
          );
          triangleDiv.style.setProperty(
            'border-left-color',
            'transparent',
            'important',
          );
          triangleDiv.style.setProperty(
            'border-right-color',
            'transparent',
            'important',
          );
        }
      }

      // ACTUALIZAR POPUP2
      const popupElement = buscar(
        markerData.popup2,
        `#content2-${device.deviceId}`,
      );

      if (popupElement) {
        const conductorElement = popupElement.querySelector('.conductor-value');
        const servicioElement = popupElement.querySelector('.servicio-value');
        const fechaElement = popupElement.querySelector('.fecha-servicio-value');
        const textos = textosServicio(device, isMovilbusUser);
        const needsRegeneration =
          !!textos.conductor !== !!conductorElement ||
          !!textos.servicioCompleto !== !!servicioElement ||
          !!textos.fecha !== !!fechaElement;

        if (needsRegeneration) {
          const newContent = getOptimizedPopupContent(device);
          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = newContent;
          const newPopupContent = tempDiv.firstElementChild;

          if (newPopupContent) {
            const originalClasses = popupElement.className;
            const originalId = popupElement.id;
            popupElement.innerHTML = newPopupContent.innerHTML;
            popupElement.className = originalClasses;
            popupElement.id = originalId;

            const bgColor = extractColor(colorScheme.popup2.bgColor, '#1f2937');
            const borderColor = extractColor(colorScheme.popup2.borderColor, '#1f2937');
            popupElement.style.setProperty('--pv2-tint', bgColor);

            popupElement.style.setProperty('background-color', bgColor, 'important');
            popupElement.style.setProperty('border-color', borderColor, 'important');

            popupElement.style.color = extractTextColor(colorScheme.popup2.textColor);
          }


          const closeButton = popupElement.querySelector(
            `#close-btn-${device.deviceId}`,
          );
          if (closeButton) {
            closeButton.addEventListener('click', () => {
              markerData.popup2.setMap(null);
              onDetailPopupClosedRef.current(device.deviceId);
            });
          }

        } else {
          const bgColor = extractColor(colorScheme.popup2.bgColor, '#1f2937');
          const borderColor = extractColor(colorScheme.popup2.borderColor, '#1f2937');
          popupElement.style.setProperty('--pv2-tint', bgColor);

          popupElement.style.setProperty('background-color', bgColor, 'important');
          popupElement.style.setProperty('border-color', borderColor, 'important');

          popupElement.style.color = extractTextColor(colorScheme.popup2.textColor);
        }

        const cameraBtn = popupElement.querySelector('.camera-track-btn') as HTMLElement;
        if (cameraBtn) {
          const isFollowed = device.deviceId === followedDeviceIdRef.current;
          cameraBtn.classList.toggle('pv2-cam-btn-active', isFollowed);
          cameraBtn.title = isFollowed ? 'Desactivar cámara fija' : 'Fijar cámara en este vehículo';
        }

        const speedElement = popupElement.querySelector('.speed-value');
        const stateElement = popupElement.querySelector('.state-value');
        const directionElement = popupElement.querySelector('.direction-value');
        const locationElement = popupElement.querySelector('.location-value');
        const streetViewLink = popupElement.querySelector('.street-view-link');
        const conductorElementFinal =
          popupElement.querySelector('.conductor-value');
        const servicioElementFinal =
          popupElement.querySelector('.servicio-value');

        if (speedElement)
          speedElement.textContent = `${Math.round(device.lastValidSpeed)}`;
        if (stateElement)
          stateElement.textContent = getEstado(device.lastValidSpeed);
        const odometerElement = popupElement.querySelector('.odometer-value');
        if (odometerElement)
          odometerElement.textContent = formatOdometerKm(kilometrajePopup(device).km);
        if (directionElement)
          directionElement.textContent = getDireccion(device.lastValidHeading);
        if (locationElement) locationElement.textContent = device.direccion;
        if (streetViewLink) {
          streetViewLink.setAttribute(
            'data-lat',
            device.lastValidLatitude.toString(),
          );
          streetViewLink.setAttribute(
            'data-lng',
            device.lastValidLongitude.toString(),
          );
        }

        if (conductorElementFinal && textos.conductor) {
          conductorElementFinal.textContent = textos.conductor;
        }
        if (servicioElementFinal && textos.servicioCompleto) {
          servicioElementFinal.textContent = textos.servicioCompleto;
        }
        const fechaElementFinal = popupElement.querySelector('.fecha-servicio-value');
        if (fechaElementFinal && textos.fecha) {
          fechaElementFinal.textContent = textos.fecha;
        }
      }
    },
    [
      getEstado,
      getDireccion,
      getColorScheme,
      getOptimizedPopupContent,
      session?.user?.username,
    ],
  );

  const handleStreetViewClick = useCallback(
    (e: MouseEvent) => {
      if (typeof window === 'undefined') return;

      const target = e.target as HTMLElement;
      const streetViewLink = target.closest('.street-view-link');

      if (streetViewLink) {
        e.preventDefault();
        const lat = parseFloat(streetViewLink.getAttribute('data-lat') || '0');
        const lng = parseFloat(streetViewLink.getAttribute('data-lng') || '0');
        openStreetView(lat, lng);
      }
    },
    [openStreetView],
  );

  const closeShareDrawer = useCallback(() => setShareDeviceId(null), []);

  const handleShareClick = useCallback((e: MouseEvent) => {
    if (typeof window === 'undefined') return;

    const target = e.target as HTMLElement;
    const shareLink = target.closest('.share-link');

    if (shareLink) {
      e.preventDefault();
      const deviceId = shareLink.getAttribute('data-device-id');
      if (deviceId) setShareDeviceId(deviceId);
    }
  }, []);

  const handleFollowLinkClick = useCallback((e: MouseEvent) => {
    if (typeof window === 'undefined') return;

    const target = e.target as HTMLElement;
    const followLink = target.closest('.follow-link');

    if (followLink) {
      e.preventDefault();
      const deviceID = followLink.getAttribute('data-device-id');
      const url = `/trackvelnew/seguirUnidad?deviceId=${deviceID}`;
      window.open(url, '_blank');
    }
  }, []);

  const toggleFollowUnit = useCallback(
    (deviceId: string) => {
      if (followedDeviceIdRef.current === deviceId) {
        followedDeviceIdRef.current = null;
        setFollowedDeviceId(null);
        updateCameraButtonStates(null);
      } else {
        // El botón siempre abre la cámara de la unidad
        followedDeviceIdRef.current = deviceId;
        setFollowedDeviceId(deviceId);
        updateCameraButtonStates(deviceId);

        // Sin "Seguir unidad seleccionada" solo se muestra la cámara: el mapa no se mueve
        if (!followPreferenceRef.current) return;

        const target = deviceList.find((d) => d.deviceId === deviceId);
        if (target && mapRef.current) {
          mapRef.current.panTo({
            lat: target.lastValidLatitude,
            lng: target.lastValidLongitude,
          });
          if ((mapRef.current.getZoom() || 6) < 16) {
            mapRef.current.setZoom(16);
          }
        }
      }
    },
    [deviceList, updateCameraButtonStates],
  );

  const handleCameraTrackClick = useCallback(
    (e: MouseEvent) => {
      if (typeof window === 'undefined') return;

      const target = e.target as HTMLElement;
      const cameraBtn = target.closest('.camera-track-btn');

      if (cameraBtn) {
        e.preventDefault();
        e.stopPropagation();
        const deviceId = cameraBtn.getAttribute('data-device-id');
        if (deviceId) {
          toggleFollowUnit(deviceId);
        }
      }
    },
    [toggleFollowUnit],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!clickListenerAttached.current) {
      const eventOptions: AddEventListenerOptions = {
        passive: false,
        capture: false,
      };

      document.addEventListener('click', handleFollowLinkClick, eventOptions);
      document.addEventListener('click', handleStreetViewClick, eventOptions);
      document.addEventListener('click', handleShareClick, eventOptions);
      document.addEventListener('click', handleCameraTrackClick, eventOptions);
      clickListenerAttached.current = true;
    }

    return () => {
      if (clickListenerAttached.current) {
        const eventOptions: AddEventListenerOptions = {
          passive: false,
          capture: false,
        };

        document.removeEventListener(
          'click',
          handleFollowLinkClick,
          eventOptions,
        );
        document.removeEventListener(
          'click',
          handleStreetViewClick,
          eventOptions,
        );
        document.removeEventListener(
          'click',
          handleShareClick,
          eventOptions,
        );
        document.removeEventListener(
          'click',
          handleCameraTrackClick,
          eventOptions,
        );
        clickListenerAttached.current = false;
      }
    };
  }, [
    handleFollowLinkClick,
    handleStreetViewClick,
    handleShareClick,
    handleCameraTrackClick,
  ]);

  const centerMap = useCallback(() => {
    if (mapRef.current) {
      mapRef.current.setCenter(center);
      mapRef.current.setZoom(6);
    }
  }, []);

  const centerUnit = useCallback(
    (
      coords: { latitud: number; longitud: number },
      explicitDeviceId?: string,
    ) => {
      if (mapRef.current) {
        const centerCoords = { lat: coords.latitud, lng: coords.longitud };
        mapRef.current.setCenter(centerCoords);
        mapRef.current.setZoom(17);

        const targetDevice = explicitDeviceId
          ? deviceList.find(
              (d) =>
                d.deviceId.toLowerCase() === explicitDeviceId.toLowerCase(),
            )
          : deviceList.find(
              (device) =>
                device.lastValidLatitude === coords.latitud &&
                device.lastValidLongitude === coords.longitud,
            );

        const deviceID = targetDevice?.deviceId;

        if (deviceID) {
          sincronizarPanelTelemetria(deviceID);
          if (markersDataRef.current[deviceID]) {
            closeOtherDetailPopups(markersDataRef.current, deviceID, (id) => onDetailPopupClosedRef.current(id));
            markersDataRef.current[deviceID].popup2.setMap(mapRef.current);
          }

          syncCameraWithSelection(deviceID);
        }
      }
    },
    [deviceList, syncCameraWithSelection, sincronizarPanelTelemetria],
  );

  useEffect(() => {
    if (mapRef.current && mapLoaded && deviceList.length > 0) {
      updateMarkersAndPopups(mapRef.current);
    }
  }, [updateMarkersAndPopups, mapLoaded, deviceList]);

  const handleMapUnmount = useCallback(() => {
    clustering.destroy();
    Object.values(markersDataRef.current).forEach((markerData) => {
      markerData.marker.setMap(null);
      markerData.popup1.setMap(null);
      markerData.popup2.setMap(null);
    });
    markersDataRef.current = {};
    iconCache.current = {};

    mapOnUnmount();
  }, [mapOnUnmount, clustering]);

  const sidebarDeviceList = useMemo(() =>
    deviceList.map((d) => {
      // Ignición: columna `ignition` (todas las unidades; null = sin ícono).
      // Combustible: solo si trae attributes (telemetría).
      const t = tieneTelemetria(d) ? leerTelemetria(d.attributes, d.ignition) : null;
      return {
        deviceId: d.deviceId,
        lastValidSpeed: d.lastValidSpeed,
        lastValidLatitude: d.lastValidLatitude,
        lastValidLongitude: d.lastValidLongitude,
        ignicion: typeof d.ignition === 'boolean' ? d.ignition : undefined,
        combustiblePct: t?.combustiblePct,
      };
    }),
    [deviceList],
  );

  const followedDevice = useMemo(
    () => deviceList.find((d) => d.deviceId === followedDeviceId) || null,
    [deviceList, followedDeviceId],
  );

  // Se lee de deviceList para que el panel se actualice con cada consulta de la API
  const telemetriaDevice = useMemo(() => {
    if (!telemetriaDeviceId) return null;
    const d = deviceList.find((x) => x.deviceId === telemetriaDeviceId);
    return d && tieneTelemetria(d) ? d : null;
  }, [deviceList, telemetriaDeviceId]);

  const hayNovedades = useMemo(() => getActiveAnnouncements().length > 0, []);

  if (!isLoaded) {
    return <Loader />;
  }

  // Las unidades con telemetría no usan el visor flotante: su cámara va siempre dentro de su panel
  const unidadEnVisor = followedDevice && !tieneTelemetria(followedDevice) ? followedDevice : null;

  return (
    <>
      {/* Avisos arriba a la izquierda, sobre el panel de unidades (nunca centrados) */}
      <Toaster richColors position="top-left" toastOptions={{ className: VELSAT_TOAST_CLASS }} />

      <div className="relative">
        {!markersLoaded && (
          <div className="absolute left-0 top-0 z-[9999] flex h-full w-full items-center justify-center bg-white/25">
            <Loader />
          </div>
        )}
        <GoogleMapComponent
          onLoad={handleMapLoad}
          onUnmount={handleMapUnmount}
          center={center}
          zoom={6}
          onCenterMap={centerMap}
        />
      </div>

      <Sidebar
        centerMap={centerMap}
        centerUnit={centerUnit}
        onFilteredIdsChange={setFilteredIdsFromSidebar}
        sharedDeviceList={sidebarDeviceList}
        mostrarTelemetria
      />

      <ExpiryAlerts />

      <ShareUnitDrawer
        deviceId={shareDeviceId}
        username={session?.user?.username || ''}
        onClose={closeShareDrawer}
      />

      {telemetriaDevice && (
        <TelemetriaPanel
          device={{
            deviceId: telemetriaDevice.deviceId,
            attributes: telemetriaDevice.attributes as Record<string, unknown>,
            lastGPSTimestamp: telemetriaDevice.lastGPSTimestamp,
            ignition: telemetriaDevice.ignition,
            lastValidSpeed: telemetriaDevice.lastValidSpeed,
            direccion: telemetriaDevice.direccion,
          }}
          username={session?.user?.username || ''}
          // Siempre, sin depender de la preferencia "Seguir unidad seleccionada (cámara fija)"
          camara={<FollowUnitCamera embedded device={telemetriaDevice} />}
          // Deja libre el visor de otra unidad (abajo a la derecha) o, si hay novedades vigentes, su botón
          rightOffset={unidadEnVisor ? 340 : hayNovedades ? 92 : 12}
          onClose={() => setTelemetriaDeviceId(null)}
        />
      )}

      {unidadEnVisor && (
        <FollowUnitCamera
          device={unidadEnVisor}
          isMinimized={isCameraMinimized}
          onToggleMinimize={() => setIsCameraMinimized((prev) => !prev)}
          pinned={cameraPinned}
          onTogglePin={() => setCameraPinned((prev) => !prev)}
          onClose={() => {
            followedDeviceIdRef.current = null;
            setFollowedDeviceId(null);
            updateCameraButtonStates(null);
          }}
        />
      )}
    </>
  );
}
