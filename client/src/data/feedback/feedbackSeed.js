import { offsetIsoDateTime } from '../hotels/hotelsSeed';

export const FEEDBACK_SEED = [
  {
    _id: 'fb-001',
    hotelId: 'hotel-paris-04',
    guestId: 'guest-01',
    bookingId: 'bk-004',
    overallRating: 5,
    ratings: {
      cleanliness: 5,
      service: 5,
      comfort: 5,
      location: 5,
      valueForMoney: 4,
    },
    title: 'Quiet Haussmann sanctuary steps from Musée d’Orsay',
    comment:
      'Maison Lumière feels like staying in a collector’s private residence. The courtyard breakfast service and attentive concierge made our Paris stay effortless.',
    isPublic: true,
    isVerified: true,
    managementReply:
      'Thank you, Eleanor. We look forward to welcoming you back to Saint-Germain on your next visit.',
    repliedBy: 'user-hadmin-04',
    repliedAt: offsetIsoDateTime(-56, 10, 30),
    createdAt: offsetIsoDateTime(-58, 14, 15),
  },
  {
    _id: 'fb-002',
    hotelId: 'hotel-geneva-01',
    guestId: 'guest-02',
    bookingId: 'bk-013',
    overallRating: 5,
    ratings: {
      cleanliness: 5,
      service: 5,
      comfort: 5,
      location: 5,
      valueForMoney: 5,
    },
    title: 'Unmatched lakefront stillness and impeccable floor butler care',
    comment:
      'The Presidential Residence terrace overlooking Mont Blanc at dawn is unforgettable. Every detail from the thermal baths to the Riva pier transfer was seamless.',
    isPublic: true,
    isVerified: true,
    managementReply:
      'We are honored by your kind words, Alexander. Your corner suite awaits you later today.',
    repliedBy: 'user-mgr-01',
    repliedAt: offsetIsoDateTime(-10, 9, 15),
    createdAt: offsetIsoDateTime(-11, 17, 20),
  },
  {
    _id: 'fb-003',
    hotelId: 'hotel-geneva-01',
    guestId: 'guest-04',
    bookingId: 'bk-007',
    overallRating: 4,
    ratings: {
      cleanliness: 5,
      service: 5,
      comfort: 4,
      location: 5,
      valueForMoney: 4,
    },
    title: 'Serene courtyard room and prompt garment care',
    comment:
      'The acoustic quietness of the garden wing made all the difference during a demanding conference week. Express pressing was returned in under two hours.',
    isPublic: true,
    isVerified: false,
    managementReply: '',
    repliedBy: null,
    repliedAt: null,
    createdAt: offsetIsoDateTime(-1, 20, 0),
  },
];
