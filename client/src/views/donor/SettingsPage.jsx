import React from 'react';
import AccountSettingsHub from '../../components/common/AccountSettingsHub.jsx';
import { useDonorPortal } from './portalContext.js';

export default function SettingsPage() {
  const donorPortal = useDonorPortal();
  return <AccountSettingsHub portal="donor" donorContext={donorPortal} />;
}
