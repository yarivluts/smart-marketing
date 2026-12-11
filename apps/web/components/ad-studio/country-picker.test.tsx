import * as React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import he from '../../messages/he.json';
import { CountryPicker } from './country-picker';

function Harness({ locale = 'en', messages = en, initial = ['IL'] }: { locale?: string; messages?: typeof en; initial?: string[] }) {
  const [value, setValue] = React.useState(initial);
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <CountryPicker value={value} onChange={setValue} label="Countries" />
    </NextIntlClientProvider>
  );
}

describe('CountryPicker other-country box', () => {
  it('adds a country as soon as two letters are typed, without pressing Enter', () => {
    render(<Harness />);
    const box = screen.getByRole('textbox', { name: 'Other country: 2-letter code, e.g. NZ' });
    fireEvent.change(box, { target: { value: 'nz' } });
    expect(within(screen.getByTestId('ad-studio-countries')).getByText('New Zealand')).toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it('explains a code that cannot work when Enter is pressed', () => {
    render(<Harness />);
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: '1' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('Type two letters, for example NZ.');
    fireEvent.change(box, { target: { value: 'n' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('has Hebrew copy for the box and the explanation', () => {
    render(<Harness locale="he" messages={he as unknown as typeof en} />);
    const box = screen.getByRole('textbox');
    expect(box).toHaveAttribute('placeholder', he.AdStudio.publish.otherCountry);
    fireEvent.change(box, { target: { value: '9' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent(he.AdStudio.publish.otherCountryInvalid);
  });
});
