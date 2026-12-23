import React, { useState } from 'react';
import type { CountryCode } from 'libphonenumber-js/min';
import { Pencil, Plus, Trash2, UserPlus, Check, X, AlertCircle, Lock, Users } from 'lucide-react';
import type { EmergencyContact } from '../types';
import { COUNTRY_OPTIONS, sanitizeSingleLine, validatePhone } from '../lib/sos';

interface ContactsViewProps {
  contacts: EmergencyContact[];
  defaultCountry: CountryCode;
  onDefaultCountryChange: (code: CountryCode) => void;
  onAddContact: (name: string, e164: string, displayPhone: string) => void;
  onUpdateContact: (id: string, name: string, e164: string, displayPhone: string) => void;
  onDeleteContact: (id: string) => void;
  onClearAllContacts: () => void;
  onGoToSos: () => void;
}

const AVATAR_GRADIENTS = [
  'from-sky-100 to-blue-200/90 text-sky-800',
  'from-indigo-100 to-violet-200/90 text-indigo-800',
  'from-emerald-100 to-teal-200/90 text-emerald-800',
  'from-amber-100 to-orange-200/90 text-amber-800',
  'from-rose-100 to-pink-200/90 text-rose-800',
];

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.trim().slice(0, 2).toUpperCase() || '?';
}

export function ContactsView({
  contacts,
  defaultCountry,
  onDefaultCountryChange,
  onAddContact,
  onUpdateContact,
  onDeleteContact,
  onClearAllContacts,
  onGoToSos,
}: ContactsViewProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const resetForm = () => {
    setName('');
    setPhone('');
    setFormError(null);
    setEditingId(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeSingleLine(name, 60);
    if (!cleanName) {
      setFormError('Enter a name for this contact.');
      return;
    }

    const validated = validatePhone(phone, defaultCountry);
    if (!validated.valid) {
      setFormError(validated.error);
      return;
    }

    const duplicate = contacts.find(
      (c) => c.phone === validated.e164 && c.id !== editingId
    );
    if (duplicate) {
      setFormError(`This number is already saved as "${duplicate.name}".`);
      return;
    }

    if (editingId) {
      onUpdateContact(editingId, cleanName, validated.e164, validated.display);
    } else {
      onAddContact(cleanName, validated.e164, validated.display);
    }
    resetForm();
  };

  const startEdit = (contact: EmergencyContact) => {
    setEditingId(contact.id);
    setName(contact.name);
    setPhone(contact.displayPhone);
    setFormError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-ink">
            Saved emergency contacts
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Choose trusted people you can alert quickly during an emergency.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
          <span>Region</span>
          <select
            value={defaultCountry}
            onChange={(e) => onDefaultCountryChange(e.target.value as CountryCode)}
            className="glass-input rounded-xl px-3 py-2 text-xs font-semibold text-ink"
          >
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label} ({c.dial})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Add / Edit Contact 3D Glass Card */}
      <form
        onSubmit={handleSubmit}
        className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4"
        noValidate
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2.5">
            <span className="icon-badge-3d flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-50 to-indigo-100 text-sky-700">
              {editingId ? (
                <Pencil className="h-4 w-4" aria-hidden="true" />
              ) : (
                <UserPlus className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            {editingId ? 'Edit contact' : 'Add a new contact'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="glass-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </button>
          )}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Name
            </label>
            <input
              id="contact-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (formError) setFormError(null);
              }}
              maxLength={60}
              placeholder="e.g. Priya, Mom, Flatmate"
              className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted"
            />
          </div>

          <div>
            <label htmlFor="contact-phone" className="block text-xs font-semibold text-ink-secondary mb-1.5">
              Phone number
            </label>
            <input
              id="contact-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder="+91 98765 43210 or local number"
              className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm text-ink tabular-nums placeholder:text-ink-muted"
            />
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-rose-200/80 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-sos"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-ink-muted flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Saved only in this browser on your device.
          </p>
          <button
            type="submit"
            className="glass-btn-dark inline-flex items-center gap-1.5 rounded-2xl px-5 py-2.5 text-sm font-semibold"
          >
            {editingId ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                Save changes
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add contact
              </>
            )}
          </button>
        </div>
      </form>

      {/* Contact List 3D Glass Card */}
      <div className="glass-panel rounded-3xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/80 bg-white/40 px-5 py-3.5">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'}
          </span>
          {contacts.length > 0 && (
            <button
              type="button"
              onClick={onGoToSos}
              className="glass-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold text-ink"
            >
              Return to SOS
            </button>
          )}
        </div>

        {contacts.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <span className="icon-badge-3d mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-white to-sky-100 text-sky-700">
              <Users className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-semibold text-ink">No saved contacts yet</p>
            <p className="mx-auto max-w-sm text-xs text-ink-secondary leading-relaxed">
              Add people you trust above, or go straight to the SOS screen and enter a
              one-time phone number for an immediate alert.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/70">
            {contacts.map((contact, idx) => {
              const isEditing = editingId === contact.id;
              const grad = AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length];
              return (
                <li
                  key={contact.id}
                  className={[
                    'flex items-center justify-between gap-3 px-5 py-4 transition-colors',
                    isEditing ? 'bg-sky-50/70' : 'hover:bg-white/45',
                  ].join(' ')}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`icon-badge-3d flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-xs font-bold ${grad}`}
                    >
                      {getInitials(contact.name)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{contact.name}</p>
                      <p className="text-xs text-ink-secondary tabular-nums mt-0.5">
                        {contact.displayPhone}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(contact)}
                      aria-label={`Edit ${contact.name}`}
                      className="glass-btn-secondary rounded-xl p-2 text-ink-secondary hover:text-ink"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === contact.id) resetForm();
                        onDeleteContact(contact.id);
                      }}
                      aria-label={`Remove ${contact.name}`}
                      className="glass-btn-secondary rounded-xl p-2 text-ink-secondary hover:text-sos"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Clear all control */}
      {contacts.length > 0 && (
        <div className="flex justify-end px-1">
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="text-xs font-medium text-ink-muted hover:text-sos transition-colors"
            >
              Remove all saved contacts
            </button>
          ) : (
            <div className="glass-panel flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs">
              <span className="text-sos font-semibold">Clear all {contacts.length} contacts?</span>
              <button
                type="button"
                onClick={() => {
                  onClearAllContacts();
                  setConfirmClear(false);
                  resetForm();
                }}
                className="rounded-xl bg-sos px-3 py-1.5 font-semibold text-white hover:bg-sos-hover"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="glass-btn-secondary rounded-xl px-3 py-1.5 font-medium text-ink"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
