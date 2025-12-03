import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../utils/api';
import {
  User,
  Mail,
  Phone,
  GraduationCap,
  BookOpen,
  UserCircle,
  CheckCircle,
  Shield,
  Save,
  AlertCircle,
} from 'lucide-react';

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form state
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [classYear, setClassYear] = useState(user?.classYear?.toString() || '');
  const [major, setMajor] = useState(user?.major || '');
  const [pronouns, setPronouns] = useState(user?.pronouns || '');

  const handleSave = async () => {
    setIsSaving(true);
    setError('');
    setSuccess('');

    try {
      const { user: updatedUser } = await api.updateProfile({
        name,
        phone: phone || null,
        classYear: classYear ? parseInt(classYear) : null,
        major: major || null,
        pronouns: pronouns || null,
      });
      updateUser(updatedUser);
      setIsEditing(false);
      setSuccess('Profile updated successfully!');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
    setClassYear(user?.classYear?.toString() || '');
    setMajor(user?.major || '');
    setPronouns(user?.pronouns || '');
    setIsEditing(false);
    setError('');
  };

  return (
    <div className="max-w-2xl mx-auto animate-fade-in">
      <h1 className="font-display text-3xl font-bold text-whitman-blue mb-6">Profile</h1>

      {/* Status Messages */}
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-red-700">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg flex items-start gap-2 text-green-700">
          <CheckCircle size={18} className="shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <div className="card overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-whitman-blue to-primary-600 p-6">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 bg-white rounded-full flex items-center justify-center text-whitman-blue text-3xl font-bold">
              {user?.name?.charAt(0)}
            </div>
            <div className="text-white">
              <h2 className="text-2xl font-semibold">{user?.name}</h2>
              <p className="text-primary-200">{user?.email}</p>
              <div className="flex items-center gap-2 mt-2">
                {user?.isVerified && (
                  <span className="inline-flex items-center gap-1 text-xs bg-white/20 px-2 py-1 rounded-full">
                    <CheckCircle size={12} />
                    Verified Whitman Account
                  </span>
                )}
                {user?.isAdmin && (
                  <span className="inline-flex items-center gap-1 text-xs bg-whitman-gold text-whitman-navy px-2 py-1 rounded-full">
                    <Shield size={12} />
                    Admin
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Form */}
        <div className="p-6 space-y-6">
          <div className="grid sm:grid-cols-2 gap-6">
            {/* Name */}
            <div>
              <label className="label flex items-center gap-1">
                <User size={14} />
                Full Name
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input"
                  required
                />
              ) : (
                <p className="text-gray-900 py-2">{user?.name}</p>
              )}
            </div>

            {/* Email (read-only) */}
            <div>
              <label className="label flex items-center gap-1">
                <Mail size={14} />
                Email
              </label>
              <p className="text-gray-900 py-2">{user?.email}</p>
            </div>

            {/* Phone */}
            <div>
              <label className="label flex items-center gap-1">
                <Phone size={14} />
                Phone Number
              </label>
              {isEditing ? (
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input"
                  placeholder="e.g., 509-555-0123"
                />
              ) : (
                <p className="text-gray-900 py-2">
                  {user?.phone || <span className="text-gray-400">Not set</span>}
                </p>
              )}
              <p className="text-xs text-gray-500 mt-1">
                Only visible to confirmed ride partners
              </p>
            </div>

            {/* Class Year */}
            <div>
              <label className="label flex items-center gap-1">
                <GraduationCap size={14} />
                Class Year
              </label>
              {isEditing ? (
                <select
                  value={classYear}
                  onChange={(e) => setClassYear(e.target.value)}
                  className="input"
                >
                  <option value="">Select year</option>
                  {[2025, 2026, 2027, 2028, 2029].map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-gray-900 py-2">
                  {user?.classYear ? `Class of ${user.classYear}` : <span className="text-gray-400">Not set</span>}
                </p>
              )}
            </div>

            {/* Major */}
            <div>
              <label className="label flex items-center gap-1">
                <BookOpen size={14} />
                Major
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="input"
                  placeholder="e.g., Computer Science"
                />
              ) : (
                <p className="text-gray-900 py-2">
                  {user?.major || <span className="text-gray-400">Not set</span>}
                </p>
              )}
            </div>

            {/* Pronouns */}
            <div>
              <label className="label flex items-center gap-1">
                <UserCircle size={14} />
                Pronouns
              </label>
              {isEditing ? (
                <input
                  type="text"
                  value={pronouns}
                  onChange={(e) => setPronouns(e.target.value)}
                  className="input"
                  placeholder="e.g., they/them, she/her, he/him"
                />
              ) : (
                <p className="text-gray-900 py-2">
                  {user?.pronouns || <span className="text-gray-400">Not set</span>}
                </p>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-4 border-t border-gray-100">
            {isEditing ? (
              <>
                <button
                  onClick={handleCancel}
                  className="btn-secondary flex-1"
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  className="btn-primary flex-1 gap-2"
                  disabled={isSaving}
                >
                  {isSaving ? (
                    <>Saving...</>
                  ) : (
                    <>
                      <Save size={16} />
                      Save Changes
                    </>
                  )}
                </button>
              </>
            ) : (
              <button onClick={() => setIsEditing(true)} className="btn-primary">
                Edit Profile
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Privacy Note */}
      <div className="mt-6 card p-4 bg-blue-50 border-blue-200">
        <h3 className="font-medium text-blue-900 mb-2">Privacy & Safety</h3>
        <ul className="text-sm text-blue-800 space-y-1">
          <li>• Your phone number is only visible to confirmed ride partners</li>
          <li>• All users must have a verified @whitman.edu email</li>
          <li>• You can report concerns about any user or ride</li>
        </ul>
      </div>
    </div>
  );
}
