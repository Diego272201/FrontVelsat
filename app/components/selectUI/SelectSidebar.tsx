import { useState } from 'react';
import { MapPin, ChevronDown } from 'lucide-react';

const options = [
  'Todas',
  'SURTIDOR 06',
  'SURTIDOR 205',
  'SURTIDOR EL SOL',
  'SURTIDOR MANCHAY 02',
  'SURTIDOR MUSA',
  'SURTIDOR R-CONCRETO',
  'SURTIDOR SAN BARTOLO',
  'CISTERNA VENTA AGUA',
];

export default function SelectSidebar({
  onRutaChange,
}: {
  onRutaChange: (ruta: string) => void;
}) {
  const [selected, setSelected] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    setSelected(value);
    onRutaChange(value);
  };

  // Resaltado solo cuando hay una ruta concreta filtrando la lista
  const isFiltering = selected !== '' && selected !== 'Todas';

  return (
    <div className="relative mx-1.5 mt-1.5 mb-1.5 flex w-[calc(100%-12px)] items-center">
      <MapPin
        className={`pointer-events-none absolute left-[11px] h-[15px] w-[15px] ${
          isFiltering ? 'text-[#113EB9]' : 'text-slate-400'
        }`}
      />

      <select
        value={selected}
        onChange={handleChange}
        aria-label="Filtrar por ruta"
        className={`h-8 w-full cursor-pointer appearance-none truncate rounded-md border bg-none py-0 pl-8 pr-8 text-[13px] font-medium shadow-sm outline-none transition-colors focus:border-[#113EB9] focus:ring-2 focus:ring-[#113EB9]/20 ${
          isFiltering
            ? 'border-[#113EB9] bg-[#eff4fe] text-[#113EB9]'
            : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
        }`}
      >
        <option value="" disabled>
          Seleccionar ruta
        </option>

        {options.map((opt) => (
          <option key={opt} value={opt} className="bg-white text-slate-700">
            {opt === 'Todas' ? 'TODAS LAS RUTAS' : opt}
          </option>
        ))}
      </select>

      <ChevronDown
        className={`pointer-events-none absolute right-2.5 h-4 w-4 ${
          isFiltering ? 'text-[#113EB9]' : 'text-slate-400'
        }`}
      />
    </div>
  );
}
