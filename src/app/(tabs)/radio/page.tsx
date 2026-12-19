import type { Metadata } from 'next';
import { RadioScreen } from '@/components/RadioScreen';

export const metadata: Metadata = { title: 'Radio' };

export default function RadioPage() {
  return <RadioScreen />;
}
