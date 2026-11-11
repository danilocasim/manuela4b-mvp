/**
 * Sign-up messages, shared by the form (checks while typing) and the server (final checks).
 * Each one says what is wrong and what to change, in plain words.
 */
export const REGISTER_COPY = {
  name: 'Enter your first and last name, for example Juan Dela Cruz.',
  username: 'Use 4 to 20 letters or numbers, with no spaces. Dots (.) and underscores (_) are OK.',
  email: 'Enter a working email address, for example juan@gmail.com.',
  contact: 'Enter your 11-digit mobile number that starts with 09, for example 0917 123 4567.',
  street: 'Choose your street from the list.',
  house: 'Enter only your house number, for example 12 or 12A.',
  idMissing: (side: 'front' | 'back') => `Add a photo of the ${side} of your ID.`,
  idType: 'This file type is not supported. Choose a JPG, PNG or WEBP photo.',
  idSize: 'This photo is too big. Each photo must be 5 MB or less.',
  idTotal: 'The two photos are too big together (8 MB limit). Choose smaller photos.',
  password: 'Your password needs at least 8 characters.',
  confirm: "The two passwords don't match. Type the same password in both boxes.",
  terms: 'Tick the box to agree to the terms before you submit.',
  usernameTaken: (u: string) => `The username "${u}" is already taken. Choose a different one.`,
  emailTaken: 'This email already has an account. Use a different email, or go back and sign in.',
  phoneTaken: 'This mobile number already has an account. Use a different number, or sign in to that account.',
  onRoster: (name: string, address: string) =>
    `${name} at ${address} is already registered with the HOA. Check your name and house number. If both are correct, ask the HOA office to give you access.`,
  emailRejected: "We can't send emails to this address. Use a different email.",
  weakPassword: 'This password is too easy to guess. Use a longer password with letters and numbers.',
  justTaken: 'Your username, email or mobile number was just used by someone else. Change it in step 1, then submit again.',
  emailFailed: "We couldn't send an email to this address, so your account wasn't created. Check the email address, then submit again.",
  rateLimited: 'Too many people are signing up right now. Wait a few minutes, then submit again.',
  uploadFailed: "We couldn't save your ID photos. Choose the photos again, then submit.",
  generic: 'Something went wrong on our side. Wait a few minutes and submit again. If it keeps happening, contact the HOA office.',
} as const;

/** How the banner names a field when the server sends the applicant back to it. */
export const REGISTER_FIELD_NAME: Record<string, string> = {
  name: 'full name',
  username: 'username',
  email: 'email',
  contact: 'mobile number',
  street: 'street',
  house: 'house number',
  front: 'ID photos',
  back: 'ID photos',
  password: 'password',
  confirm: 'password',
  terms: 'agreement to the terms',
};
