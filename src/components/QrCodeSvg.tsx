import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export const QrCodeSvg: React.FC<{ value: string; size?: number }> = ({ value, size = 112 }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, { margin: 1, width: size * 2, color: { dark: '#0f172a', light: '#ffffff' } })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg flex items-center justify-center text-xs font-mono text-slate-500"
      >
        QR
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className="bg-white p-1.5 rounded-lg border border-slate-200 inline-flex items-center justify-center overflow-hidden shrink-0"
    >
      <img
        src={dataUrl}
        width={size - 12}
        height={size - 12}
        alt={`Order QR code for ${value}`}
        className="w-full h-full object-contain"
      />
    </div>
  );
};
