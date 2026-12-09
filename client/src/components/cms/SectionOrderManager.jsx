import { useState } from 'react';
import {
  FiArrowDown,
  FiArrowUp,
  FiChevronDown,
  FiChevronUp,
  FiEye,
  FiEyeOff,
  FiPlus,
  FiTrash2,
} from 'react-icons/fi';
import { Badge, Button } from '../index';
import MediaPickerField from './MediaPickerField';

const SECTION_LABELS = {
  hero: 'Hero & Search Banner',
  featured_hotels: 'Featured Hotels',
  about_philosophy: 'About & Philosophy',
  facilities: 'Dining, Spa, Gym & Facilities',
  experiences: 'Guest Experiences',
  offers: 'Special Offers',
  promotional_banner: 'Promotional Banner',
  testimonials: 'Guest Testimonials',
  editorial_gallery: 'Photo Showcase',
  contact: 'Contact & Support Section',
  overview: 'Hotel Overview & Story',
  amenities: 'Included Amenities',
  rooms: 'Rooms & Suites',
  banners: 'Announcements & Banners',
  reviews: 'Verified Guest Reviews',
};

/**
 * SectionOrderManager – Reusable editor for toggling visibility, reordering sections,
 * and editing section titles, descriptions, CTAs, pillars, contact info, and images.
 */
const SectionOrderManager = ({
  sections = [],
  onChange,
  scope = 'global',
  hotelId = null,
}) => {
  const [expandedId, setExpandedId] = useState(sections[0]?.id || null);

  const ordered = [...sections].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

  const commit = (nextList) => {
    onChange?.(
      nextList.map((sec, idx) => ({
        ...sec,
        order: idx,
      }))
    );
  };

  const updateSection = (id, patch) => {
    commit(
      ordered.map((sec) => (sec.id === id ? { ...sec, ...patch } : sec))
    );
  };

  const handleMove = (idx, delta) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= ordered.length) return;
    const copy = [...ordered];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    commit(copy);
  };

  const handlePillarChange = (section, pIdx, field, value) => {
    const pillars = [...(section.pillars || [])];
    pillars[pIdx] = { ...pillars[pIdx], [field]: value };
    updateSection(section.id, { pillars });
  };

  const handleAddPillar = (section) => {
    const pillars = [...(section.pillars || [])];
    const num = String(pillars.length + 1).padStart(2, '0');
    pillars.push({ number: num, title: 'New Highlight', description: '' });
    updateSection(section.id, { pillars });
  };

  const handleRemovePillar = (section, pIdx) => {
    const pillars = (section.pillars || []).filter((_, idx) => idx !== pIdx);
    updateSection(section.id, { pillars });
  };

  return (
    <div className="d-grid gap-3">
      {ordered.map((sec, idx) => {
        const isOpen = expandedId === sec.id;
        const label = SECTION_LABELS[sec.type] || sec.id;
        const hasImage = [
          'hero',
          'about_philosophy',
          'promotional_banner',
          'contact',
        ].includes(sec.type);

        return (
          <div key={sec.id} className="cms-section-card">
            <div className="cms-section-card__head">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <span className="badge bg-light text-dark border">#{idx + 1}</span>
                <strong className="text-navy">{label}</strong>
                <Badge variant={sec.isVisible !== false ? 'success' : 'neutral'} size="sm">
                  {sec.isVisible !== false ? 'Visible' : 'Hidden'}
                </Badge>
              </div>

              <div className="d-flex align-items-center gap-1 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  aria-label={`Move ${label} up`}
                >
                  <FiArrowUp size={14} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={idx === ordered.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  aria-label={`Move ${label} down`}
                >
                  <FiArrowDown size={14} />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={sec.isVisible !== false ? <FiEyeOff /> : <FiEye />}
                  onClick={() =>
                    updateSection(sec.id, { isVisible: sec.isVisible === false })
                  }
                >
                  {sec.isVisible !== false ? 'Hide' : 'Show'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  rightIcon={isOpen ? <FiChevronUp /> : <FiChevronDown />}
                  onClick={() => setExpandedId(isOpen ? null : sec.id)}
                >
                  {isOpen ? 'Collapse' : 'Edit Content'}
                </Button>
              </div>
            </div>

            {isOpen && (
              <div className="cms-section-card__body">
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="small fw-semibold d-block">
                      Eyebrow Label
                      <input
                        type="text"
                        className="form-control form-control-sm mt-1"
                        value={sec.eyebrow || ''}
                        onChange={(e) => updateSection(sec.id, { eyebrow: e.target.value })}
                      />
                    </label>
                  </div>

                  <div className="col-md-8">
                    <label className="small fw-semibold d-block">
                      Section Heading
                      <input
                        type="text"
                        className="form-control form-control-sm mt-1"
                        value={sec.title || ''}
                        onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                      />
                    </label>
                  </div>

                  <div className="col-12">
                    <label className="small fw-semibold d-block">
                      Subtitle / Description
                      <textarea
                        rows={2}
                        className="form-control form-control-sm mt-1"
                        value={sec.description || ''}
                        onChange={(e) => updateSection(sec.id, { description: e.target.value })}
                      />
                    </label>
                  </div>

                  {sec.type === 'about_philosophy' && (
                    <div className="col-12">
                      <label className="small fw-semibold d-block">
                        Detailed About Paragraph
                        <textarea
                          rows={3}
                          className="form-control form-control-sm mt-1"
                          value={sec.body || ''}
                          onChange={(e) => updateSection(sec.id, { body: e.target.value })}
                        />
                      </label>
                    </div>
                  )}

                  {sec.type === 'promotional_banner' && (
                    <div className="col-md-4">
                      <label className="small fw-semibold d-block">
                        Badge Text
                        <input
                          type="text"
                          className="form-control form-control-sm mt-1"
                          value={sec.badgeText || ''}
                          onChange={(e) => updateSection(sec.id, { badgeText: e.target.value })}
                        />
                      </label>
                    </div>
                  )}

                  {['hero', 'featured_hotels', 'about_philosophy', 'facilities', 'experiences', 'offers', 'promotional_banner', 'contact'].includes(
                    sec.type
                  ) && (
                    <>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Primary Button Label
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.ctaLabel || ''}
                            onChange={(e) => updateSection(sec.id, { ctaLabel: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Primary Button Link
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.ctaTo || ''}
                            onChange={(e) => updateSection(sec.id, { ctaTo: e.target.value })}
                          />
                        </label>
                      </div>
                    </>
                  )}

                  {['about_philosophy', 'contact'].includes(sec.type) && (
                    <>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Secondary Button Label
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.secondaryCtaLabel || ''}
                            onChange={(e) =>
                              updateSection(sec.id, { secondaryCtaLabel: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <div className="col-md-4">
                        <label className="small fw-semibold d-block">
                          Secondary Button Link
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.secondaryCtaTo || ''}
                            onChange={(e) =>
                              updateSection(sec.id, { secondaryCtaTo: e.target.value })
                            }
                          />
                        </label>
                      </div>
                    </>
                  )}

                  {sec.maxItems !== undefined && (
                    <div className="col-md-3">
                      <label className="small fw-semibold d-block">
                        Max Items Shown
                        <input
                          type="number"
                          min={1}
                          max={24}
                          className="form-control form-control-sm mt-1"
                          value={sec.maxItems || 4}
                          onChange={(e) =>
                            updateSection(sec.id, { maxItems: Number(e.target.value) || 4 })
                          }
                        />
                      </label>
                    </div>
                  )}

                  {sec.type === 'contact' && (
                    <>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Contact Address
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.address || ''}
                            onChange={(e) => updateSection(sec.id, { address: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Phone Number
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.phone || ''}
                            onChange={(e) => updateSection(sec.id, { phone: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Email Address
                          <input
                            type="email"
                            className="form-control form-control-sm mt-1"
                            value={sec.email || ''}
                            onChange={(e) => updateSection(sec.id, { email: e.target.value })}
                          />
                        </label>
                      </div>
                      <div className="col-md-6">
                        <label className="small fw-semibold d-block">
                          Support Hours
                          <input
                            type="text"
                            className="form-control form-control-sm mt-1"
                            value={sec.hours || ''}
                            onChange={(e) => updateSection(sec.id, { hours: e.target.value })}
                          />
                        </label>
                      </div>
                    </>
                  )}

                  {hasImage && (
                    <div className="col-12">
                      <MediaPickerField
                        label={`${label} Image`}
                        value={{
                          url: sec.image || '',
                          alt: sec.imageAlt || '',
                          caption: sec.imageCaption || '',
                        }}
                        onChange={(picked) =>
                          updateSection(sec.id, {
                            image: picked?.url || '',
                            imageAlt: picked?.alt || '',
                            imageCaption: picked?.caption || '',
                          })
                        }
                        scope={scope}
                        hotelId={hotelId}
                        defaultTag={sec.type === 'hero' ? 'hero' : 'hotel'}
                        showCaption={sec.type === 'about_philosophy'}
                      />
                    </div>
                  )}

                  {sec.type === 'about_philosophy' && (
                    <div className="col-12 pt-2 border-top">
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <strong className="small text-navy">About / Philosophy Highlights</strong>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<FiPlus />}
                          onClick={() => handleAddPillar(sec)}
                        >
                          Add Highlight
                        </Button>
                      </div>
                      <div className="d-grid gap-2">
                        {(sec.pillars || []).map((pillar, pIdx) => (
                          <div key={`${pillar.number}-${pIdx}`} className="p-2 border rounded bg-white">
                            <div className="row g-2 align-items-center">
                              <div className="col-2 col-md-1">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={pillar.number || ''}
                                  onChange={(e) =>
                                    handlePillarChange(sec, pIdx, 'number', e.target.value)
                                  }
                                />
                              </div>
                              <div className="col-10 col-md-4">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={pillar.title || ''}
                                  onChange={(e) =>
                                    handlePillarChange(sec, pIdx, 'title', e.target.value)
                                  }
                                  placeholder="Title"
                                />
                              </div>
                              <div className="col-10 col-md-6">
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={pillar.description || ''}
                                  onChange={(e) =>
                                    handlePillarChange(sec, pIdx, 'description', e.target.value)
                                  }
                                  placeholder="Description"
                                />
                              </div>
                              <div className="col-2 col-md-1 text-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleRemovePillar(sec, pIdx)}
                                  aria-label="Remove highlight"
                                >
                                  <FiTrash2 size={14} />
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default SectionOrderManager;
