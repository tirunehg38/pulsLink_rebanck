import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import TransferHub from '../../components/transfers/TransferHub.jsx';

export default function AdminTransfersPanel({ centralBank, facilities = [], onRefreshStats }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="hospital-page-heading" style={{ marginBottom: '4px' }}>
        <div>
          <ArrowLeftRight size={42} />
          <div>
            <h1>Central &amp; Branch Blood Transfers</h1>
            <p>
              Coordinate supply requests and live cold-chain deliveries across Central Blood Bank, Mini Blood Banks, and Hospitals
            </p>
          </div>
        </div>
      </div>

      <TransferHub
        facilityId={centralBank?.id || null}
        facilityName={centralBank?.name || 'Central Blood Bank'}
        isAdminMode={true}
        allFacilities={facilities}
        onChanged={onRefreshStats}
      />
    </div>
  );
}
