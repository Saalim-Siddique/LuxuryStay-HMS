export const STATIC_SITE_CONFIG = {
  brand: {
    name: 'LuxuryStay',
    subtitle: 'Hotels & Resorts',
    monogram: 'LS',
    faviconUrl: '/favicon.svg',
    footerTagline:
      'A collection of welcoming hotels and resorts designed for comfort, calm spaces, and thoughtful service.',
    copyrightText: 'LuxuryStay Hospitality. All rights reserved.',
  },
  navigation: {
    items: [
      { id: 'nav-hotels', label: 'Hotels', to: '/hotels', type: 'route' },
      { id: 'nav-about', label: 'About', to: '/#about', type: 'hash' },
      { id: 'nav-experiences', label: 'Experiences', to: '/#experiences', type: 'hash' },
      { id: 'nav-contact', label: 'Contact', to: '/#contact', type: 'hash' },
    ],
    portalSignInLabel: 'Portal Sign In',
    portalLoggedInLabel: 'My Portal',
    mobilePortalGuestLabel: 'Guest & Staff Portal',
    mobilePortalLoggedInLabel: 'Open My Portal',
    primaryCtaLabel: 'Book a Stay',
    primaryCtaTo: '/booking',
  },
  footer: {
    collectionHeading: 'Our Hotels',
    allPropertiesLabel: 'All Hotels',
    reservationsHeading: 'Quick Links',
    reservationsLinks: [
      { id: 'ft-book', label: 'Book a Stay', to: '/booking' },
      { id: 'ft-experiences', label: 'Guest Experiences', to: '/#experiences' },
      { id: 'ft-about', label: 'About Us', to: '/#about' },
      { id: 'ft-portal', label: 'Guest & Staff Portal', to: '/login' },
    ],
    conciergeHeading: 'Contact & Support',
    concierge: {
      address: 'Quai du Mont-Blanc 28, 1201 Geneva, Switzerland',
      phone: '+41 22 555 0100',
      email: 'concierge@luxurystay.com',
      hoursNote: 'Our reservations desk is open 24 hours a day to help with your stay.',
    },
    bottomLinks: [
      { id: 'ftb-dir', label: 'Hotels Directory', to: '/hotels' },
      { id: 'ftb-book', label: 'Direct Booking', to: '/booking' },
    ],
  },
  seo: {
    defaultTitle: 'LuxuryStay — Comfortable Hotels & Resorts',
    defaultDescription:
      'Browse LuxuryStay hotels, rooms, dining, spa facilities, and direct booking offers across our destinations.',
    pages: {
      hotels: {
        title: 'All Hotels — LuxuryStay',
        description:
          'Search and filter LuxuryStay hotels by destination, dates, star rating, and facilities.',
      },
      booking: {
        title: 'Book Your Stay — LuxuryStay',
        description:
          'Check live room availability, transparent pricing, and confirm your hotel reservation online.',
      },
    },
  },
  pageCopy: {
    searchBar: {
      destinationLabel: 'Destination or Hotel',
      destinationPlaceholder: 'Geneva, Kyoto, Paris, Ravello…',
      checkInLabel: 'Check-in',
      checkOutLabel: 'Check-out',
      guestsLabel: 'Guests',
      heroSubmitLabel: 'Check Availability',
      directorySubmitLabel: 'Update Search',
    },
    hotelsPage: {
      eyebrow: 'Hotel Directory',
      title: 'Our Hotels & Resorts',
      description: 'Search live room availability by city, stay dates, star rating, or hotel facilities.',
      filterTitle: 'Filter Hotels',
      emptyTitle: 'No hotels match your search',
      emptyDescription: 'Try clearing some filters, changing your dates, or searching a different city.',
      resetButtonLabel: 'Reset All Filters',
    },
    bookingPage: {
      eyebrow: 'Direct Booking',
      title: 'Complete Your Reservation',
      confirmedTitle: 'Reservation Confirmed',
      subtitle: 'Choose your hotel, room type, dates, and guest details with live availability checks.',
      confirmedSubtitle: 'Your booking is saved in your guest portal with full rate details.',
      badgeLabel: 'Live Availability · Direct Rates',
      termsText: 'I confirm the stay dates and hotel cancellation policy for this booking.',
      submitButtonLabel: 'Confirm Reservation',
    },
    authPages: {
      brandEyebrow: 'LuxuryStay Hospitality',
      loginHeadline: 'Welcome back to your stay.',
      loginSubtext: 'Sign in to manage your hotel operations or view your personal guest bookings.',
      registerHeadline: 'A simpler way to manage your stay.',
      registerSubtext:
        'Create your guest account to view bookings, invoices, service requests, and reviews.',
    },
    notFoundPage: {
      title: 'Page Not Found',
      description: 'The page you are looking for could not be found.',
      ctaLabel: 'Return Home',
    },
  },
};

export const STATIC_HOTEL_PAGE_CONFIG = {
  sidebar: {
    eyebrow: 'Direct Booking',
    title: 'Plan Your Stay',
    description: 'Book directly with live room availability and clear pricing.',
    infoCardTitle: 'Check-in & Hotel Information',
  },
  sections: [
    { id: 'overview', type: 'overview', eyebrow: 'About This Hotel' },
    { id: 'amenities', type: 'amenities', eyebrow: 'Hotel Amenities', title: 'Included Amenities' },
    {
      id: 'facilities',
      type: 'facilities',
      eyebrow: 'Dining, Spa & Facilities',
      title: 'On-Site Facilities & Services',
      description: 'Explore restaurants, wellness areas, and guest services available during your stay.',
    },
    {
      id: 'rooms',
      type: 'rooms',
      eyebrow: 'Rooms & Suites',
      title: 'Choose Your Room',
      description: 'Pick your check-in and check-out dates to see live room availability.',
    },
    { id: 'reviews', type: 'reviews', eyebrow: 'Guest Reviews', title: 'Verified Guest Feedback' },
  ],
};
