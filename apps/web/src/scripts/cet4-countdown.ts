const countdowns = [...document.querySelectorAll<HTMLElement>('[data-cet4-countdown]')];

if (countdowns.length) {
  // The written dates keep the countdown aligned with the published CET schedule.
  const examDates = [
    '2026-12-12T09:00:00+08:00',
    '2027-06-12T09:00:00+08:00',
    '2027-12-11T09:00:00+08:00',
    '2028-06-10T09:00:00+08:00',
    '2028-12-09T09:00:00+08:00',
  ].map(value => new Date(value));

  function secondSaturday(year: number, month: number) {
    const first = new Date(`${year}-${String(month).padStart(2, '0')}-01T09:00:00+08:00`);
    const firstSaturday = 1 + ((6 - first.getUTCDay() + 7) % 7);
    return new Date(`${year}-${String(month).padStart(2, '0')}-${String(firstSaturday + 7).padStart(2, '0')}T09:00:00+08:00`);
  }

  function nextExam(now: number) {
    const listed = examDates.find(date => date.getTime() > now);
    if (listed) return listed;
    const year = new Date(now).getUTCFullYear();
    return [year, year + 1, year + 2]
      .flatMap(item => [secondSaturday(item, 6), secondSaturday(item, 12)])
      .sort((left, right) => left.getTime() - right.getTime())
      .find(date => date.getTime() > now) ?? secondSaturday(year + 3, 6);
  }

  function updateDateLabel(target: Date) {
    const dateLabel = countdowns[0].querySelector<HTMLElement>('[data-cet4-countdown-date]');
    if (!dateLabel) return;
    const parts = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'long',
    }).formatToParts(target);
    const value = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value ?? '';
    dateLabel.textContent = `${value('year')} 年 ${value('month')} 月 ${value('day')} 日 · ${value('weekday')}`;
  }

  let target = nextExam(Date.now());

  function update() {
    const now = Date.now();
    if (target.getTime() <= now) target = nextExam(now);
    const totalSeconds = Math.max(0, Math.floor((target.getTime() - now) / 1000));
    const dayValue = Math.floor(totalSeconds / 86_400);
    const hourValue = Math.floor((totalSeconds % 86_400) / 3_600);
    const minuteValue = Math.floor((totalSeconds % 3_600) / 60);
    const secondValue = totalSeconds % 60;
    for (const countdown of countdowns) {
      const days = countdown.querySelector<HTMLElement>('[data-cet4-countdown-days]');
      const hours = countdown.querySelector<HTMLElement>('[data-cet4-countdown-hours]');
      const minutes = countdown.querySelector<HTMLElement>('[data-cet4-countdown-minutes]');
      const seconds = countdown.querySelector<HTMLElement>('[data-cet4-countdown-seconds]');
      const stateLabel = countdown.querySelector<HTMLElement>('[data-cet4-countdown-state]');
      if (days) days.textContent = String(dayValue).padStart(2, '0');
      if (hours) hours.textContent = String(hourValue).padStart(2, '0');
      if (minutes) minutes.textContent = String(minuteValue).padStart(2, '0');
      if (seconds) seconds.textContent = String(secondValue).padStart(2, '0');
      if (stateLabel) stateLabel.textContent = '距离开考还有';
    }
    updateDateLabel(target);
  }

  update();
  window.setInterval(update, 1_000);
}
