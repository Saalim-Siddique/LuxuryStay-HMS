import { calcNights } from './formatters';

export const slugifyText = (value = '') =>
  String(value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const toIsoDate = (dateObj) => {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const TODAY_ISO = toIsoDate(new Date());

export const getDefaultStayDates = (offsetDays = 14, stayNights = 3) => {
  const start = new Date();
  start.setDate(start.getDate() + offsetDays);
  const end = new Date(start);
  end.setDate(end.getDate() + stayNights);
  return {
    checkIn: toIsoDate(start),
    checkOut: toIsoDate(end),
  };
};

export const formatHotelLocation = (hotel) => {
  if (!hotel?.address) return '';
  const { city, country } = hotel.address;
  return [city, country].filter(Boolean).join(', ');
};

export const formatFullAddress = (hotel) => {
  if (!hotel?.address) return '';
  const { street, city, postalCode, country } = hotel.address;
  return [street, [postalCode, city].filter(Boolean).join(' '), country].filter(Boolean).join(', ');
};

export const FALLBACK_HOTEL_IMAGE = '/images/public/hotel-geneva-meridian.jpg';
export const FALLBACK_ROOM_IMAGE = '/images/public/room-classic-garden.jpg';

export const applyImageFallback = (fallbackUrl) => (event) => {
  const img = event.currentTarget;
  if (img.dataset.fallbackApplied) return;
  img.dataset.fallbackApplied = '1';
  img.src = fallbackUrl;
};

export const normalizePublicRoomType = (rt) => {
  if (!rt) return null;
  const id = String(rt.id || rt._id || '');
  const rawMedia =
    Array.isArray(rt.media) && rt.media.length > 0
      ? rt.media
      : Array.isArray(rt.images) && rt.images.length > 0
      ? rt.images
      : rt.coverImage
      ? [rt.coverImage]
      : [FALLBACK_ROOM_IMAGE];

  const normalizedImages = rawMedia.map((img, idx) =>
    typeof img === 'string'
      ? { url: img, caption: rt.name || `Room View ${idx + 1}`, alt: rt.name || '' }
      : {
          url: img.url || FALLBACK_ROOM_IMAGE,
          caption: img.caption || img.alt || rt.name || `Room View ${idx + 1}`,
          alt: img.alt || rt.name || '',
          isPrimary: Boolean(img.isPrimary),
          order: Number(img.order ?? idx),
        }
  );

  const primary = normalizedImages.find((m) => m.isPrimary) || normalizedImages[0];

  return {
    ...rt,
    id,
    _id: rt._id || id,
    slug: rt.slug || slugifyText(rt.name) || id,
    category: rt.category || 'Suite & Room',
    tagline: rt.tagline || rt.description || '',
    view: rt.view || rt.bedConfiguration || 'Hotel View',
    coverImage: rt.coverImage || primary?.url || FALLBACK_ROOM_IMAGE,
    images: normalizedImages,
    amenities: Array.isArray(rt.amenities) ? rt.amenities : [],
  };
};

export const normalizePublicHotel = (hotel, roomTypes = [], reviewSummary = null) => {
  if (!hotel) return null;
  const id = String(hotel.id || hotel._id || '');
  const hotelRooms = roomTypes
    .filter((rt) => String(rt.hotelId) === id && rt.isActive !== false)
    .map(normalizePublicRoomType)
    .sort((a, b) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0) || Number(a.basePrice || 0) - Number(b.basePrice || 0));

  const rawMedia =
    Array.isArray(hotel.media) && hotel.media.length > 0
      ? hotel.media
      : Array.isArray(hotel.images) && hotel.images.length > 0
      ? hotel.images
      : hotel.coverImage
      ? [hotel.coverImage]
      : [FALLBACK_HOTEL_IMAGE];

  const normalizedImages = rawMedia.map((img, idx) =>
    typeof img === 'string'
      ? { url: img, caption: hotel.name || `Hotel View ${idx + 1}`, alt: hotel.name || '' }
      : {
          url: img.url || FALLBACK_HOTEL_IMAGE,
          caption: img.caption || img.alt || hotel.name || `Hotel View ${idx + 1}`,
          alt: img.alt || hotel.name || '',
          isPrimary: Boolean(img.isPrimary),
          order: Number(img.order ?? idx),
        }
  );

  const primary = normalizedImages.find((m) => m.isPrimary) || normalizedImages[0];
  const coverImage = hotel.coverImage || primary?.url || FALLBACK_HOTEL_IMAGE;

  return {
    ...hotel,
    id,
    _id: hotel._id || id,
    propertyType: hotel.propertyType || `${hotel.starRating || 5}-Star Hotel`,
    tagline: hotel.tagline || hotel.description || 'LuxuryStay Collection',
    coverImage,
    images: normalizedImages,
    amenities: Array.isArray(hotel.amenities) ? hotel.amenities : [],
    startingPrice:
      hotelRooms.length > 0
        ? Math.min(...hotelRooms.map((r) => Number(r.basePrice || 0)))
        : 0,
    roomTypeCount: hotelRooms.length,
    rooms: hotelRooms,
    reviewScore: reviewSummary?.averageRating ?? hotel.reviewScore ?? null,
    reviewCount: reviewSummary?.totalReviews ?? hotel.reviewCount ?? 0,
  };
};

export const getRoomPrimaryImage = (room) => {
  const first = room?.images?.[0];
  if (!first) return { url: FALLBACK_ROOM_IMAGE, caption: room?.name || 'Suite' };
  if (typeof first === 'string') return { url: first, caption: room?.name || 'Suite' };
  return { url: first.url || FALLBACK_ROOM_IMAGE, caption: first.caption || room?.name || 'Suite' };
};

export const nightsCount = (checkIn, checkOut) => calcNights(checkIn, checkOut);
