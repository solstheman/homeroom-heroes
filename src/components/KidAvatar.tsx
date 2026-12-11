import React from 'react';
import leoProfile from '../assets/avatars/leo_profile.png';
import mayaProfile from '../assets/avatars/maya_profile.png';
import samProfile from '../assets/avatars/sam_profile.png';
import leoForward from '../assets/avatars/leo_forward.png';
import mayaForward from '../assets/avatars/maya_forward.png';
import samForward from '../assets/avatars/sam_forward.png';

type AvatarVariant = 'profile' | 'forward';

const HERO_AVATARS: Record<string, { profile: string; forward: string }> = {
  leo: { profile: leoProfile, forward: leoForward },
  maya: { profile: mayaProfile, forward: mayaForward },
  sam: { profile: samProfile, forward: samForward },
};

interface KidAvatarProps {
  kidId: string;
  name: string;
  color: string;
  variant?: AvatarVariant;
  className?: string;
}

/**
 * Displays pixel-art portrait avatars for playable kids (`profile` in battle, `forward` elsewhere),
 * falling back to an initial badge.
 */
export const KidAvatar: React.FC<KidAvatarProps> = ({
  kidId,
  name,
  color,
  variant = 'forward',
  className = 'kid-avatar',
}) => {
  const entry = HERO_AVATARS[kidId];
  const avatarSrc = entry ? entry[variant] : undefined;

  if (avatarSrc) {
    return (
      <div
        className={`${className} has-image`}
        style={{ backgroundColor: color }}
      >
        <img src={avatarSrc} alt={name} className="kid-avatar-img" />
      </div>
    );
  }

  return (
    <div className={className} style={{ backgroundColor: color }}>
      {name.charAt(0)}
    </div>
  );
};
