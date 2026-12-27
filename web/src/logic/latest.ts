/** Shows the answers to a request asked again and again, and ignores those that arrive too late. */
export class Latest {
  private asked = 0;
  private shown = 0;

  /** Shows the answer, unless a more recent one is already there. */
  async take<T>(answer: Promise<T>, show: (value: T) => void): Promise<void> {
    this.asked += 1;
    const turn = this.asked;
    const value = await answer;
    if (turn <= this.shown) return;
    this.shown = turn;
    show(value);
  }

  /** Something has just changed: the requests already sent no longer count. */
  outdate(): void {
    this.shown = this.asked;
  }
}
