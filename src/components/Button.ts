export const Button = (href: string, newTab?: boolean) => {
  const button = document.createElement('a');
  button.style.margin = '4px';
  button.style.border = '1px solid rgba(255, 255, 255, 0.15)';
  button.style.padding = '6px 12px';
  button.style.borderRadius = '8px';
  button.style.background = 'rgba(255, 255, 255, 0.08)';
  button.style.color = '#e2e8f0';
  button.style.textDecoration = 'none';
  button.style.fontSize = '12px';
  button.style.fontWeight = '500';
  button.style.letterSpacing = '0.01em';
  button.style.transition = 'background 0.15s ease, border-color 0.15s ease, transform 0.15s ease';
  button.style.display = 'inline-flex';
  button.style.alignItems = 'center';
  button.style.gap = '4px';
  button.style.whiteSpace = 'nowrap';
  button.classList.add('jadeship-btn');

  if (newTab) {
    button.target = '_blank';
    button.rel = 'noreferrer';
  }

  button.href = href;
  return button;
};
