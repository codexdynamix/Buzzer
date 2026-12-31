import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Shield, Eye, Users, Clock, Save } from 'lucide-react';
import { accountPreferencesAPI, contactsAPI, type AccountContact } from '@/services/apiService';
import {
  DEFAULT_ACCOUNT_PRIVACY_SETTINGS,
  type AccountPrivacySettings,
} from '@/types/privacySettings';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

const PrivacySettings: React.FC = () => {
  const [productUpdatesOptIn, setProductUpdatesOptIn] = useState(false);
  const [isConsentLoading, setIsConsentLoading] = useState(true);
  const [isConsentSaving, setIsConsentSaving] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AccountPrivacySettings>(DEFAULT_ACCOUNT_PRIVACY_SETTINGS);
  const [isSettingsLoading, setIsSettingsLoading] = useState(true);
  const [isSettingsSaving, setIsSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaveError, setSettingsSaveError] = useState<string | null>(null);
  const [blockedContacts, setBlockedContacts] = useState<AccountContact[]>([]);
  const [contacts, setContacts] = useState<AccountContact[]>([]);
  const [showContactManager, setShowContactManager] = useState(false);
  const [isContactsLoading, setIsContactsLoading] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contactError, setContactError] = useState<string | null>(null);
  const [busyContactId, setBusyContactId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void accountPreferencesAPI.getPrivacySettings()
      .then(value => { if (active) setSettings(value); })
      .catch(error => { if (active) setSettingsError(errorMessage(error, 'Could not load privacy settings')); })
      .finally(() => { if (active) setIsSettingsLoading(false); });
    void accountPreferencesAPI.getBlockedContacts()
      .then(value => { if (active) setBlockedContacts(value); })
      .catch(error => { if (active) setContactError(errorMessage(error, 'Could not load blocked contacts')); });
    void accountPreferencesAPI.getMarketingConsent()
      .then(response => { if (active) setProductUpdatesOptIn(response.consent === 'opted-in'); })
      .catch(error => { if (active) setConsentError(errorMessage(error, 'Could not load product update preference')); })
      .finally(() => { if (active) setIsConsentLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!showContactManager) return;
    let active = true;
    setIsContactsLoading(true);
    setContactError(null);
    void contactsAPI.getContacts()
      .then(value => { if (active) setContacts(value); })
      .catch(error => { if (active) setContactError(errorMessage(error, 'Could not load contacts')); })
      .finally(() => { if (active) setIsContactsLoading(false); });
    return () => { active = false; };
  }, [showContactManager]);

  function updateSetting<K extends keyof AccountPrivacySettings>(key: K, value: AccountPrivacySettings[K]) {
    setSettings(previous => ({ ...previous, [key]: value }));
  }

  const handleProductUpdatesChange = async (optedIn: boolean) => {
    setIsConsentSaving(true);
    setConsentError(null);
    try {
      await accountPreferencesAPI.setMarketingConsent(optedIn);
      setProductUpdatesOptIn(optedIn);
      toast.success(optedIn ? 'Product updates enabled' : 'Product updates disabled');
    } catch (error) {
      setConsentError(errorMessage(error, 'Could not update product update preference'));
    } finally {
      setIsConsentSaving(false);
    }
  };

  const handleSave = async () => {
    setIsSettingsSaving(true);
    setSettingsSaveError(null);
    try {
      const saved = await accountPreferencesAPI.savePrivacySettings(settings);
      setSettings(saved);
      toast.success('Privacy settings saved');
    } catch (error) {
      setSettingsSaveError(errorMessage(error, 'Could not save privacy settings'));
    } finally {
      setIsSettingsSaving(false);
    }
  };

  const retryLoadingSettings = async () => {
    setIsSettingsLoading(true);
    setSettingsError(null);
    try {
      setSettings(await accountPreferencesAPI.getPrivacySettings());
    } catch (error) {
      setSettingsError(errorMessage(error, 'Could not load privacy settings'));
    } finally {
      setIsSettingsLoading(false);
    }
  };

  const updateProfileVisibility = (value: string) => {
    if (value === 'everyone' || value === 'contacts' || value === 'nobody') {
      updateSetting('profileVisibility', value);
    }
  };

  const updateGroupPermission = (value: string) => {
    if (value === 'everyone' || value === 'contacts' || value === 'nobody') {
      updateSetting('groupsPermission', value);
    }
  };

  const handleBlock = async (contact: AccountContact) => {
    setBusyContactId(contact.id);
    setContactError(null);
    try {
      const blocked = await accountPreferencesAPI.blockContact(contact.id);
      setBlockedContacts(previous => [...previous.filter(item => item.id !== contact.id), blocked]);
      setContacts(previous => previous.filter(item => item.id !== contact.id));
      toast.success(`${contact.name} blocked`);
    } catch (error) {
      setContactError(errorMessage(error, 'Could not block this contact'));
    } finally {
      setBusyContactId(null);
    }
  };

  const handleUnblock = async (contact: AccountContact) => {
    setBusyContactId(contact.id);
    setContactError(null);
    try {
      await accountPreferencesAPI.unblockContact(contact.id);
      setBlockedContacts(previous => previous.filter(item => item.id !== contact.id));
      toast.success(`${contact.name} unblocked`);
      if (showContactManager) {
        setContacts(await contactsAPI.getContacts());
      }
    } catch (error) {
      setContactError(errorMessage(error, 'Could not unblock this contact'));
    } finally {
      setBusyContactId(null);
    }
  };

  const blockedIds = new Set(blockedContacts.map(contact => contact.id));
  const availableContacts = contacts.filter(contact =>
    !blockedIds.has(contact.id) &&
    contact.name.toLocaleLowerCase().includes(contactSearch.trim().toLocaleLowerCase())
  );
  const controlsDisabled = isSettingsLoading || isSettingsSaving || settingsError !== null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Privacy Settings</CardTitle>
        <CardDescription>Control who can see your information and how it is used.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
          <div className="space-y-1">
            <Label htmlFor="productUpdatesOptIn">Optional product updates</Label>
            <p className="text-sm text-muted-foreground">
              Receive occasional Buzzer product news and offers through in-app messages. Essential account and security messages are unaffected.
            </p>
            {consentError && <p className="text-sm text-destructive" role="alert">{consentError}</p>}
          </div>
          <Switch
            id="productUpdatesOptIn"
            checked={productUpdatesOptIn}
            disabled={isConsentLoading || isConsentSaving}
            onCheckedChange={value => { void handleProductUpdatesChange(value); }}
            aria-label="Receive optional product updates"
          />
        </div>

        {settingsError && (
          <div className="flex items-center justify-between gap-3" role="alert">
            <p className="text-sm text-destructive">{settingsError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => { void retryLoadingSettings(); }}>
              Retry
            </Button>
          </div>
        )}
        {settingsSaveError && <p className="text-sm text-destructive" role="alert">{settingsSaveError}</p>}

        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="profileVisibility">Profile visibility</Label>
              </div>
              <Select
                value={settings.profileVisibility}
                onValueChange={updateProfileVisibility}
                disabled={controlsDisabled}
              >
                <SelectTrigger id="profileVisibility" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="everyone">Everyone</SelectItem>
                  <SelectItem value="contacts">Contacts only</SelectItem>
                  <SelectItem value="nobody">Nobody</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              Profile details are shown to everyone, existing chat contacts, or nobody. Your name remains visible in conversations.
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="lastSeen">Last seen</Label>
              </div>
              <Switch
                id="lastSeen"
                checked={settings.lastSeen}
                disabled={controlsDisabled}
                onCheckedChange={value => updateSetting('lastSeen', value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">Allow chat contacts to see when you were last online.</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="readReceipts">Read receipts</Label>
              </div>
              <Switch
                id="readReceipts"
                checked={settings.readReceipts}
                disabled={controlsDisabled}
                onCheckedChange={value => updateSetting('readReceipts', value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">Let senders know when you have read their messages.</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="onlineStatus">Online status</Label>
              </div>
              <Switch
                id="onlineStatus"
                checked={settings.onlineStatus}
                disabled={controlsDisabled}
                onCheckedChange={value => updateSetting('onlineStatus', value)}
              />
            </div>
            <p className="text-sm text-muted-foreground">Show chat contacts when you are online.</p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <Label htmlFor="groupsPermission">Group invitations</Label>
              </div>
              <Select
                value={settings.groupsPermission}
                onValueChange={updateGroupPermission}
                disabled={controlsDisabled}
              >
                <SelectTrigger id="groupsPermission" className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="everyone">Everyone</SelectItem>
                  <SelectItem value="contacts">Contacts only</SelectItem>
                  <SelectItem value="nobody">Nobody</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">Choose who can add you when creating a group.</p>
          </div>
        </div>

        <div className="border-t pt-4">
          <h3 className="mb-3 flex items-center gap-2 text-lg font-medium">
            <Shield className="h-4 w-4" /> Blocked contacts
          </h3>
          {contactError && <p className="mb-3 text-sm text-destructive" role="alert">{contactError}</p>}
          {blockedContacts.length > 0 ? (
            <div className="space-y-2">
              {blockedContacts.map(contact => (
                <div key={contact.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <span className="truncate">{contact.name}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyContactId === contact.id}
                    onClick={() => { void handleUnblock(contact); }}
                  >
                    {busyContactId === contact.id ? 'Saving…' : 'Unblock'}
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No blocked contacts.</p>
          )}

          <Button
            variant="outline"
            className="mt-4 w-full"
            aria-expanded={showContactManager}
            onClick={() => setShowContactManager(value => !value)}
          >
            {showContactManager ? 'Close contact manager' : 'Manage blocked contacts'}
          </Button>

          {showContactManager && (
            <div className="mt-4 space-y-3 rounded-lg border p-4">
              <Label htmlFor="blockContactSearch">Search accounts to block</Label>
              <Input
                id="blockContactSearch"
                value={contactSearch}
                onChange={event => setContactSearch(event.target.value)}
                placeholder="Search by name"
              />
              {isContactsLoading ? (
                <p className="text-sm text-muted-foreground">Loading accounts…</p>
              ) : availableContacts.length > 0 ? (
                <ul className="max-h-64 space-y-2 overflow-y-auto">
                  {availableContacts.map(contact => (
                    <li key={contact.id} className="flex items-center justify-between gap-3 rounded-md bg-muted/40 p-2">
                      <span className="truncate">{contact.name}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyContactId === contact.id}
                        onClick={() => { void handleBlock(contact); }}
                      >
                        {busyContactId === contact.id ? 'Saving…' : 'Block'}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matching accounts available to block.</p>
              )}
            </div>
          )}
        </div>
      </CardContent>
      <CardFooter>
        <Button onClick={() => { void handleSave(); }} className="w-full" disabled={controlsDisabled}>
          <Save className="mr-2 h-4 w-4" />
          {isSettingsSaving ? 'Saving…' : 'Save Privacy Settings'}
        </Button>
      </CardFooter>
    </Card>
  );
};

export default PrivacySettings;
