import { ShieldAlert } from 'lucide-react';

export default function Logo({ light = false, size = 'md' }) {
  const iconSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconSize} rounded-xl bg-brand flex items-center justify-center shadow-sm relative`}
      >
        <ShieldAlert className="w-5 h-5 text-white" />
        <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-emergency border-2 border-white" />
      </div>
      <div className="leading-tight">
        <span
          className={`font-display font-bold tracking-tight ${
            size === 'sm' ? 'text-base' : 'text-lg'
          } ${light ? 'text-white' : 'text-navy'}`}
        >
          Relief<span className="text-brand">Sync</span>
        </span>
        <span
          className={`block text-[10px] font-medium uppercase tracking-wider ${
            light ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          Crisis Logistics
        </span>
      </div>
    </div>
  );
}
