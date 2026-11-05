import React from 'react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import { AlertTriangle, AlertCircle, Info } from 'lucide-react';

/**
 * Standard PulseLink Confirmation & Destructive Action Dialog
 */
export default function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title = 'Are you sure?',
  description,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'destructive',
  loading = false,
}) {
  const iconMap = {
    destructive: AlertTriangle,
    warning: AlertCircle,
    info: Info,
  };

  const IconComponent = iconMap[variant] || AlertTriangle;
  const isDestructive = variant === 'destructive';

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      maxWidth="max-w-md"
      showClose={!loading}
    >
      <div className="space-y-4 text-center sm:text-left">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3.5">
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              isDestructive
                ? 'bg-red-950/60 text-red-400 border border-red-500/30'
                : 'bg-amber-950/60 text-amber-400 border border-amber-500/30'
            }`}
          >
            <IconComponent className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-bold text-white">{title}</h4>
            {description && (
              <p className="text-xs sm:text-sm text-[#9CA3AF] leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-[#1F2937]">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={loading}
          >
            {cancelText}
          </Button>
          <Button
            variant={isDestructive ? 'emergency' : 'dispatch'}
            size="sm"
            onClick={onConfirm}
            loading={loading}
          >
            {confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
