import React from 'react';
import { Minus, Plus } from 'lucide-react';
import Badge from '../common/Badge.jsx';

/**
 * PulseLink 8-Group Blood Inventory Matrix
 * Directly matching Screenshot 11-10-04.png
 * 
 * Supports:
 * - 8 blood groups: A+, A-, B+, B-, AB+, AB-, O+, O-
 * - Real-time stock status (HEALTHY INVENTORY vs RESTOCK NEEDED · X UNITS)
 * - Interactive [-] and [+] unit steppers backed by PUT /api/hospitals/:id/stock
 * - Dynamic summary metrics (Total Units & Restock Alerts)
 */
export default function BloodInventoryMatrix({
  inventory = {},
  onUpdateUnits,
  className = ''
}) {
  const bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

  // Calculate summary metrics
  const totalUnits = bloodTypes.reduce((sum, type) => sum + (Number(inventory[type]) || 0), 0);
  const criticalCount = bloodTypes.filter(type => (inventory[type] ?? 0) <= 2).length;

  const handleDecrement = (type) => {
    onUpdateUnits?.(type, -1);
  };

  const handleIncrement = (type) => {
    onUpdateUnits?.(type, 1);
  };

  return (
    <div className={`rounded-xl bg-[#111827] border border-[#1F2937] p-4 sm:p-5 flex flex-col justify-between ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
          Blood inventory
        </h2>
        {criticalCount > 0 ? (
          <Badge variant="critical" size="xs" dot pulse>
            {criticalCount} {criticalCount === 1 ? 'restock alert' : 'restock alerts'}
          </Badge>
        ) : (
          <Badge variant="verified" size="xs" dot>
            All groups healthy
          </Badge>
        )}
      </div>

      {/* 8-Group Matrix Grid (2 rows of 4) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        {bloodTypes.map((type) => {
          const units = inventory[type] ?? 0;
          const isCritical = units <= 2;
          const formattedUnits = String(units).padStart(2, '0');

          return (
            <div
              key={type}
              className={`p-3 rounded-xl transition-all duration-150 flex flex-col justify-between ${
                isCritical
                  ? 'bg-red-950/20 border border-red-500/60 shadow-[0_0_12px_rgba(239,68,68,0.12)]'
                  : 'bg-[#182233]/40 border border-[#1F2937] hover:border-[#374151]'
              }`}
            >
              {/* Row 1: Type label and unit count */}
              <div className="flex items-baseline justify-between">
                <span className="text-base sm:text-lg font-extrabold text-white tracking-tight">
                  {type}
                </span>
                <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white tracking-tight">
                  {formattedUnits}
                </span>
              </div>

              {/* Row 2: Status label */}
              <div className="mt-1 mb-3">
                {isCritical ? (
                  <div className="text-[9.5px] font-bold tracking-wider text-[#EF4444] uppercase leading-tight truncate">
                    RESTOCK NEEDED · {units} {units === 1 ? 'UNIT' : 'UNITS'}
                  </div>
                ) : (
                  <div className="text-[9.5px] font-bold tracking-wider text-[#10B981] uppercase leading-tight truncate">
                    HEALTHY INVENTORY
                  </div>
                )}
              </div>

              {/* Row 3: Dedicated [-] and [+] Stepper Buttons */}
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleDecrement(type)}
                  disabled={units <= 0}
                  className="flex-1 h-7 rounded bg-[#182233] hover:bg-[#1F2937] active:bg-[#111827] text-gray-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed border border-[#374151] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label={`Decrement ${type} units`}
                >
                  <Minus className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  onClick={() => handleIncrement(type)}
                  className="flex-1 h-7 rounded bg-[#182233] hover:bg-[#1F2937] active:bg-[#111827] text-gray-300 hover:text-white border border-[#374151] flex items-center justify-center transition-colors cursor-pointer"
                  aria-label={`Increment ${type} units`}
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Ribbon */}
      <div className="flex items-center justify-between pt-3.5 mt-3.5 border-t border-[#1F2937] text-[11px] font-semibold tracking-wider uppercase text-[#6B7280]">
        <span>{totalUnits} TOTAL UNITS</span>
        <span>DEMO COUNTS / SESSION ONLY</span>
      </div>
    </div>
  );
}
