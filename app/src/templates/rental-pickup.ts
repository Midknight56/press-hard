import type { Template } from './types.js';

/** The first of two dated events of one rental. Not one of the five forms of the first screen: it starts from the rental buttons. */
export const rentalPickup: Template = {
  id: 'rental-pickup',
  title: 'Rental pickup',
  fields: [
    { id: 'item', label: 'Item', kind: 'text', required: true },
    { id: 'condition', label: 'Condition', kind: 'choice', options: ['good', 'worn', 'damaged'], required: true },
    { id: 'mileage', label: 'Mileage', kind: 'number', unit: 'km', min: 0, required: true },
    { id: 'fuel', label: 'Fuel', kind: 'choice', options: ['full', 'half', 'empty'], required: false },
    { id: 'damage', label: 'Damage notes', kind: 'text', required: true },
    { id: 'photo-front', label: 'Photo, front', kind: 'photo', required: true },
    { id: 'photo-back', label: 'Photo, back', kind: 'photo', required: false },
  ],
};