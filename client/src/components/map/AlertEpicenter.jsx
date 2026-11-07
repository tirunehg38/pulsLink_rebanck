import React from 'react';
import { Circle } from 'react-leaflet';

/**
 * PulseLink 15 km Operational Zone Epicenter
 * Draws the spatial boundary around Felege Hiwot Hospital
 */
export default function AlertEpicenter({
  center = [11.5942, 37.3914],
  radiusMeters = 15000,
  variant = 'emergency'
}) {
  const pathOptions = React.useMemo(() => {
    if (variant === 'emergency') {
      return {
        color: '#EF4444',
        fillColor: '#991B1B',
        fillOpacity: 0.05,
        weight: 1.5,
        dashArray: '4, 6'
      };
    }
    return {
      color: '#22D3EE',
      fillColor: '#0E7490',
      fillOpacity: 0.05,
      weight: 1.5,
      dashArray: '4, 6'
    };
  }, [variant]);

  return (
    <Circle
      center={center}
      radius={radiusMeters}
      pathOptions={pathOptions}
    />
  );
}
