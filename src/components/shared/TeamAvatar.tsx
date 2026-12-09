import React, { useEffect, useState } from 'react';
import { isSafeHttpUrl } from '../../domain/validation';

interface TeamAvatarProps {
  nombre: string;
  nombreCorto: string;
  colorPrimario: string;
  escudoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 text-[11px] rounded-lg',
  md: 'w-10 h-10 text-xs rounded-xl',
  lg: 'w-14 h-14 text-base rounded-2xl',
};

export const TeamAvatar: React.FC<TeamAvatarProps> = ({
  nombre,
  nombreCorto,
  colorPrimario,
  escudoUrl,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [escudoUrl]);

  const safeEscudoUrl = escudoUrl && isSafeHttpUrl(escudoUrl) ? escudoUrl : null;

  if (safeEscudoUrl && !imgFailed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} shrink-0 overflow-hidden bg-white border border-slate-200 flex items-center justify-center`}
      >
        <img
          src={safeEscudoUrl}
          alt={`Escudo de ${nombre}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain p-0.5"
        />
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} shrink-0 flex items-center justify-center font-display font-bold tracking-wider text-white select-none`}
      style={{ backgroundColor: colorPrimario || '#0F172A' }}
      aria-hidden="true"
    >
      {nombreCorto.slice(0, 4).toUpperCase()}
    </div>
  );
};
