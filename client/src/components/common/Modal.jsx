import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * PulseLink Standardized Accessible Modal
 * Styled with Panel (#111827) and Divider (#1F2937) matching Photo 3 & 5 specs.
 */
export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  badge,
  icon: Icon,
  children,
  maxWidth = 'max-w-xl',
  showClose = true,
  className = ''
}) {
  const overlayRef = useRef(null);

  // Close on Escape key press
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    }
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={overlayRef}
      onClick={(e) => {
        if (e.target === overlayRef.current) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#090D16]/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`
          relative w-full ${maxWidth} bg-[#111827] border border-[#1F2937] rounded-2xl shadow-2xl overflow-hidden
          transition-all duration-200 transform scale-100 my-8
          ${className}
        `}
      >
        {/* Modal Header */}
        {(title || badge || showClose) && (
          <div className="flex items-start justify-between p-5 sm:p-6 border-b border-[#1F2937]">
            <div className="space-y-1.5 pr-6">
              {badge && <div>{badge}</div>}
              {title && (
                <div className="flex items-center gap-2.5">
                  {Icon && <Icon className="w-5 h-5 text-red-500 shrink-0" />}
                  <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                    {title}
                  </h3>
                </div>
              )}
              {subtitle && (
                <p className="text-xs sm:text-sm text-[#9CA3AF]">
                  {subtitle}
                </p>
              )}
            </div>

            {showClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-white hover:bg-[#182233] transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Modal Body */}
        <div className="p-5 sm:p-6">
          {children}
        </div>
      </div>
    </div>
  );
}
