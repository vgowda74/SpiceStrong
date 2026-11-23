import React from 'react';
import SessionKeepAwake from '@/components/SessionKeepAwake';

/** Mount only while the focused, foreground scan is in progress. */
export default function ScanKeepAwake() {
  return <SessionKeepAwake scope="body-scan" />;
}
