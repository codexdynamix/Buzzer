import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  User, Phone, MapPin, Eye, EyeOff,
  Save, Edit2, X, Check, KeyRound, Loader2, ArrowLeft,
  ShieldCheck, Store,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { realAuthAPI } from '@/services/authService';
import { toast } from 'sonner';
import AppLayout from '@/components/layout/AppLayout';
import { useLocalization } from '@/i18n/LocalizationContext';
import { processProfilePhoto } from '@/lib/processProfilePhoto';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const PLATFORMS = [
  { key: 'whatsapp', label: 'WhatsApp', color: '#25D366', emoji: '💬' },
  { key: 'viber',    label: 'Viber',    color: '#7360F2', emoji: '📞' },
  { key: 'telegram', label: 'Telegram', color: '#229ED9', emoji: '✈️' },
  { key: 'signal',   label: 'Signal',   color: '#3A76F0', emoji: '🔒' },
  { key: 'messenger',label: 'Messenger',color: '#0078FF', emoji: '💙' },
] as const;

const inputCls = 'w-full px-4 py-2.5 rounded-xl text-sm font-medium outline-none transition-all';
const inputStyle = { backgroundColor: '#F9F7F4', border: '1px solid #E8E2D8', color: '#0F1923' };
const inputFocusStyle = { outline: 'none', boxShadow: '0 0 0 2px #1a1f3633' };

function Field({ label, icon: Icon, children }: { label: string; icon: any; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold mb-1.5" style={{ color: '#6E7A8A' }}>{label}</label>
      <div className="relative">
        <Icon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: '#C9A96E' }} />
        {children}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const { user, updateUser, isAccountView } = useAuth();
  const { t } = useLocalization();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // ── Profile state ──────────────────────────────────────────
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [profile, setProfile] = useState({
    name: user?.name ?? '',
    bio: user?.bio ?? '',
    location: user?.location ?? '',
    contactPhone: user?.contactPhone ?? '',
    profileImageUrl: user?.profileImageUrl ?? '',
    whatsapp:  user?.whatsapp  ?? false,
    viber:     user?.viber     ?? false,
    telegram:  user?.telegram  ?? false,
    signal:    user?.signal    ?? false,
    messenger: user?.messenger ?? false,
  });

  // ── Password state ─────────────────────────────────────────
  const [pwSection, setPwSection] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [isChangingSellerMode, setIsChangingSellerMode] = useState(false);

  const initials = profile.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';

  // ── Handlers ───────────────────────────────────────────────
  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const profileImageUrl = await processProfilePhoto(file);
      setProfile(current => ({ ...current, profileImageUrl }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not process this image');
    } finally {
      input.value = '';
    }
  };

  const handleSaveProfile = async () => {
    if (!profile.name.trim()) return toast.error(t('Name is required'));
    setIsSaving(true);
    try {
      const data = await realAuthAPI.updateProfile({
        name: profile.name,
        bio: profile.bio,
        location: profile.location,
        contactPhone: profile.contactPhone,
        profileImageUrl: profile.profileImageUrl,
        whatsapp:  profile.whatsapp,
        viber:     profile.viber,
        telegram:  profile.telegram,
        signal:    profile.signal,
        messenger: profile.messenger,
      });
      updateUser(data.user ?? profile);
      toast.success(t('Profile saved!'));
      setIsEditing(false);
    } catch (err: any) {
      toast.error(err.message || 'Could not save profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (isAccountView) return toast.error('Password changes are disabled during read-only account view');
    if (!newPw) return toast.error(t('Enter a new password'));
    if (newPw.length < 6) return toast.error(t('At least 6 characters'));
    if (newPw !== confirmPw) return toast.error(t("Passwords don't match"));
    setSavingPw(true);
    try {
      await realAuthAPI.changePassword(currentPw, newPw);
      toast.success(t('Password updated!'));
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      setPwSection(false);
    } catch (err: any) {
      toast.error(err.message || 'Password change failed');
    } finally {
      setSavingPw(false);
    }
  };

  const [confirmPauseSellingOpen, setConfirmPauseSellingOpen] = useState(false);

  const performSellerModeChange = async (enabled: boolean) => {
    setIsChangingSellerMode(true);
    try {
      const response = await realAuthAPI.updateSellerMode(enabled);
      updateUser(response.user);
      toast.success(enabled ? 'Seller mode enabled' : 'Selling paused');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update seller mode');
    } finally {
      setIsChangingSellerMode(false);
    }
  };

  const changeSellerMode = async () => {
    if (isAccountView) return toast.error('Seller mode cannot be changed during read-only account view');
    const enabled = user?.sellerModeEnabled !== true;
    if (!enabled) {
      setConfirmPauseSellingOpen(true);
      return;
    }
    await performSellerModeChange(true);
  };

  const hasPassword = !!user?.email; // email users have passwords; phone-only may not

  return (
    <AppLayout withSidebar>
      <div className="w-full min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">

        {/* Header */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="mb-7">
          <button
            onClick={() => navigate(-1)}
            className="flex items-center gap-1.5 text-sm font-medium mb-4 transition-colors hover:text-[#0F1923]"
            style={{ color: '#6E7A8A' }}
          >
            <ArrowLeft size={14} /> {t('Back')}
          </button>
          <h1 className="text-2xl font-bold" style={{ color: '#0F1923', letterSpacing: '-0.03em' }}>{t('My profile')}</h1>
          <p className="text-sm mt-1" style={{ color: '#6E7A8A' }}>{t('Manage your identity, contact details, and security')}</p>
        </motion.div>

        <div className="w-full overflow-hidden rounded-2xl" style={{ border: '1px solid #E8E2D8', backgroundColor: '#fff' }}>
          {/* ── Profile ── */}
          <motion.section className="px-5 py-5 sm:px-8 sm:py-7" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: 0.04 }}>
              <div className="flex items-center justify-between gap-4 pb-4" style={{ borderBottom: '1px solid #F0EBE1' }}>
                <div>
                  <p className="font-bold text-sm" style={{ color: '#0F1923' }}>{t('Profile Information')}</p>
                  <p className="text-xs mt-0.5" style={{ color: '#6E7A8A' }}>{t('Your public display name, bio, and location')}</p>
                </div>
                {!isEditing ? (
                  <button
                    onClick={() => setIsEditing(true)}
                    className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-all"
                    style={{ backgroundColor: '#F0EBE1', color: '#1A3353', border: '1px solid #E8D9BC' }}
                  >
                    <Edit2 size={11} /> {t('Edit')}
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button onClick={() => setIsEditing(false)} className="w-7 h-7 rounded-full flex items-center justify-center" style={{ backgroundColor: '#F5F2EC', color: '#6E7A8A' }}>
                      <X size={12} />
                    </button>
                    <button
                      onClick={handleSaveProfile}
                      disabled={isSaving}
                      className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full transition-all disabled:opacity-50"
                      style={{ backgroundColor: '#1A3353', color: '#fff' }}
                    >
                      {isSaving ? <Loader2 size={11} className="animate-spin" /> : <><Save size={11} /> {t('Save')}</>}
                    </button>
                  </div>
                )}
              </div>

              <div className="pt-5">
                {isEditing ? (
                  <div className="grid gap-6 md:grid-cols-[160px_minmax(0,1fr)]">
                    <div className="flex items-center gap-4 md:flex-col md:items-start">
                      <div className="relative shrink-0">
                        <div
                          className="w-20 h-20 rounded-2xl overflow-hidden flex items-center justify-center"
                          style={{ backgroundColor: '#F0EBE1', border: '2px solid #E8D9BC' }}
                        >
                          {profile.profileImageUrl ? (
                            <img src={profile.profileImageUrl} alt="avatar" className="w-full h-full object-cover" />
                          ) : (
                            <span className="text-2xl font-bold" style={{ color: '#C9A96E' }}>{initials}</span>
                          )}
                        </div>
                        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
                      </div>
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-semibold px-3 py-1.5 rounded-full transition-all"
                        style={{ backgroundColor: '#F0EBE1', color: '#1A3353', border: '1px solid #E8D9BC' }}
                      >
                        {t('Change photo')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Field label={t('Full name')} icon={User}>
                        <input
                          value={profile.name}
                          onChange={e => setProfile(p => ({ ...p, name: e.target.value }))}
                          placeholder={t('Your full name')}
                          className={inputCls + ' pl-9'}
                          style={inputStyle}
                        />
                      </Field>
                      <Field label="Location" icon={MapPin}>
                        <input
                          value={profile.location}
                          onChange={e => setProfile(p => ({ ...p, location: e.target.value }))}
                          placeholder={t('e.g. London, UK')}
                          className={inputCls + ' pl-9'}
                          style={inputStyle}
                        />
                      </Field>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold mb-1.5" style={{ color: '#6E7A8A' }}>{t('Bio')}</label>
                        <textarea
                          value={profile.bio}
                          onChange={e => setProfile(p => ({ ...p, bio: e.target.value }))}
                          rows={3}
                          placeholder={t('A short description about yourself…')}
                          className="w-full px-4 py-2.5 rounded-xl text-sm font-medium outline-none resize-none transition-all"
                          style={inputStyle}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-20 rounded-2xl overflow-hidden flex items-center justify-center shrink-0" style={{ backgroundColor: '#F0EBE1', border: '2px solid #E8D9BC' }}>
                        {profile.profileImageUrl ? (
                          <img src={profile.profileImageUrl} alt="avatar" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-2xl font-bold" style={{ color: '#C9A96E' }}>{initials}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-base truncate" style={{ color: '#0F1923' }}>{profile.name || 'Your Name'}</p>
                        <p className="text-sm truncate mt-0.5" style={{ color: '#6E7A8A' }}>{user?.email || user?.phoneNumber || ''}</p>
                        {user?.role === 'admin' && (
                          <span className="inline-block mt-2 text-xs font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: '#fef3c7', color: '#d97706' }}>
                            Admin
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs" style={{ color: '#6E7A8A' }}>{t('Location')}</p>
                        <p className="text-sm font-medium mt-1" style={{ color: '#0F1923' }}>{profile.location || t('Not provided')}</p>
                      </div>
                      <div>
                        <p className="text-xs" style={{ color: '#6E7A8A' }}>{t('Bio')}</p>
                        <p className="text-sm font-medium mt-1" style={{ color: '#0F1923' }}>{profile.bio || t('Not provided')}</p>
                      </div>
                    </div>
                  </>
                )}
              </div>
          </motion.section>

          {(user?.role === 'user' || user?.role === 'seller') && (
            <motion.section className="border-t px-5 py-5 sm:px-8 sm:py-7" style={{ borderColor: '#E8E2D8' }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: 0.08 }}>
              <h2 className="mb-4 font-bold text-sm" style={{ color: '#0F1923' }}>Seller mode</h2>
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: '#F0EBE1' }}>
                      <Store size={17} style={{ color: '#C9A96E' }} />
                    </div>
                    <div>
                      <p className="text-sm font-bold" style={{ color: '#0F1923' }}>
                        {user.sellerModeEnabled ? 'Enabled' : 'Not enabled'}
                      </p>
                      <p className="mt-1 max-w-2xl text-xs leading-5" style={{ color: '#6E7A8A' }}>
                        {user.sellerModeEnabled
                          ? 'Your listings and storefront are visible. Pausing hides them without deleting them.'
                          : 'Turn on seller mode to publish listings and a storefront. Your customer access stays active.'}
                      </p>
                      {isAccountView && <p className="mt-2 text-xs font-medium text-amber-700">Changes are disabled in read-only account view.</p>}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void changeSellerMode()}
                      disabled={isChangingSellerMode || isAccountView}
                      className="rounded-xl px-4 py-2.5 text-sm font-bold transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
                      style={{
                        backgroundColor: user.sellerModeEnabled ? '#F5F2EC' : '#1A3353',
                        border: user.sellerModeEnabled ? '1px solid #E8E2D8' : '1px solid #1A3353',
                        color: user.sellerModeEnabled ? '#34475A' : '#fff',
                      }}
                    >
                      {isChangingSellerMode ? 'Saving…' : user.sellerModeEnabled ? 'Pause selling' : 'Start selling'}
                    </button>
                    {user.sellerModeEnabled && (
                      <button
                        type="button"
                        onClick={() => navigate('/dashboard/my-listings')}
                        className="rounded-xl px-4 py-2.5 text-sm font-semibold"
                        style={{ border: '1px solid #E8E2D8', color: '#1A3353' }}
                      >
                        Seller workspace
                      </button>
                    )}
                  </div>
                </div>
            </motion.section>
          )}

          {/* ── Contact / Phone ── */}
          <motion.section className="border-t px-5 py-5 sm:px-8 sm:py-7" style={{ borderColor: '#E8E2D8' }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: 0.12 }}>
            <h2 className="mb-4 font-bold text-sm" style={{ color: '#0F1923' }}>{t('Contact Details')}</h2>
              <div className="space-y-4">
                {/* Registered account phone (read-only) */}
                {user?.phoneNumber && (
                  <div className="flex items-center gap-3 p-3 rounded-xl" style={{ backgroundColor: '#F9F7F4', border: '1px solid #E8E2D8' }}>
                    <Phone size={14} style={{ color: '#C9A96E' }} />
                    <div>
                      <p className="text-xs" style={{ color: '#6E7A8A' }}>{t('Account phone (WhatsApp sign-in)')}</p>
                      <p className="text-sm font-semibold" style={{ color: '#0F1923' }}>{user.phoneNumber}</p>
                    </div>
                  </div>
                )}

                {/* Seller contact phone (editable) */}
                <Field label={t('Public Contact Number')} icon={Phone}>
                  <input
                    value={profile.contactPhone}
                    onChange={e => setProfile(p => ({ ...p, contactPhone: e.target.value }))}
                    placeholder="+44 7700 900000"
                    className={inputCls + ' pl-9'}
                    style={inputStyle}
                  />
                </Field>

                {/* Platform toggles */}
                <div>
                  <label className="block text-xs font-semibold mb-2" style={{ color: '#6E7A8A' }}>{t('Reachable via')}</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PLATFORMS.map(pl => {
                      const isOn = profile[pl.key as keyof typeof profile] as boolean;
                      return (
                        <button
                          key={pl.key}
                          onClick={() => setProfile(p => ({ ...p, [pl.key]: !p[pl.key as keyof typeof p] }))}
                          className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all"
                          style={{
                            backgroundColor: isOn ? `${pl.color}18` : '#F9F7F4',
                            border: `1px solid ${isOn ? pl.color + '55' : '#E8E2D8'}`,
                            color: isOn ? pl.color : '#6E7A8A',
                          }}
                        >
                          <span>{pl.emoji}</span>
                          <span>{pl.label}</span>
                          {isOn && <Check size={10} className="ml-auto" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={handleSaveProfile}
                    disabled={isSaving}
                    className="w-full sm:w-auto py-3 px-5 rounded-xl text-sm font-bold transition-all disabled:opacity-50"
                    style={{ backgroundColor: '#1A3353', color: '#fff' }}
                  >
                    {isSaving ? <Loader2 size={15} className="animate-spin" /> : t('Save Contact Settings')}
                  </button>
                </div>
              </div>
          </motion.section>

          {/* ── Password ── */}
          <motion.section className="border-t px-5 py-5 sm:px-8 sm:py-7" style={{ borderColor: '#E8E2D8' }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, delay: 0.16 }}>
              <button
                disabled={isAccountView}
                className="w-full flex items-center justify-between gap-4 text-left transition-colors"
                onClick={() => setPwSection(s => !s)}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#F5F2EC' }}>
                    <KeyRound size={14} style={{ color: '#C9A96E' }} />
                  </div>
                  <div className="text-left">
                    <p className="font-bold text-sm" style={{ color: '#0F1923' }}>
                      {hasPassword ? t('Change Password') : t('Set a Password')}
                    </p>
                    {!hasPassword && (
                      <p className="text-xs mt-0.5" style={{ color: '#6E7A8A' }}>
                        {t('Add email/password login to your account')}
                      </p>
                    )}
                  </div>
                </div>
                {isAccountView ? (
                  <span className="text-xs text-[#778596]">Disabled in read-only view</span>
                ) : (
                  <span className="text-xs font-semibold px-3 py-1 rounded-full transition-all" style={{ backgroundColor: '#F0EBE1', color: '#1A3353' }}>
                    {pwSection ? t('Cancel') : t('Change')}
                  </span>
                )}
              </button>

              {pwSection && (
                <div className="mt-5 max-w-3xl space-y-4">
                  {hasPassword && (
                    <div>
                      <label className="block text-xs font-semibold mb-1.5" style={{ color: '#6E7A8A' }}>{t('Current Password')}</label>
                      <div className="relative">
                        <input
                          type={showCurrent ? 'text' : 'password'}
                          value={currentPw}
                          onChange={e => setCurrentPw(e.target.value)}
                          placeholder={t('Your current password')}
                          className={inputCls + ' pr-10'}
                          style={inputStyle}
                          autoFocus
                        />
                        <button type="button" onClick={() => setShowCurrent(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: '#94a3b8' }}>
                          {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold mb-1.5" style={{ color: '#6E7A8A' }}>{t('New Password')}</label>
                    <div className="relative">
                      <input
                        type={showNew ? 'text' : 'password'}
                        value={newPw}
                        onChange={e => setNewPw(e.target.value)}
                        placeholder={t('At least 6 characters')}
                        className={inputCls + ' pr-10'}
                        style={inputStyle}
                        autoFocus={!hasPassword}
                      />
                      <button type="button" onClick={() => setShowNew(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2" style={{ color: '#94a3b8' }}>
                        {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5" style={{ color: '#6E7A8A' }}>{t('Confirm New Password')}</label>
                    <input
                      type="password"
                      value={confirmPw}
                      onChange={e => setConfirmPw(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleChangePassword()}
                      placeholder={t('Repeat your new password')}
                      className={inputCls}
                      style={inputStyle}
                    />
                    {confirmPw && newPw !== confirmPw && (
                      <p className="mt-1 text-xs" style={{ color: '#ef4444' }}>{t("Passwords don't match")}</p>
                    )}
                  </div>

                  <button
                    onClick={handleChangePassword}
                    disabled={savingPw || !newPw || (newPw !== confirmPw)}
                    className="w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-40"
                    style={{ backgroundColor: '#1A3353', color: '#fff' }}
                  >
                    {savingPw ? <Loader2 size={15} className="animate-spin" /> : <><ShieldCheck size={14} /> {t('Update Password')}</>}
                  </button>
                </div>
              )}
          </motion.section>

        </div>
      </div>
      <AlertDialog open={confirmPauseSellingOpen} onOpenChange={setConfirmPauseSellingOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pause selling?</AlertDialogTitle>
            <AlertDialogDescription>
              Your public listings and business pages will be hidden while paused, and preserved so you can resume anytime.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep selling</AlertDialogCancel>
            <AlertDialogAction onClick={() => void performSellerModeChange(false)}>
              Pause selling
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
