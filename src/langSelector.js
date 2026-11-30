export const langSelectorHtml = `<div
  class="_1e5cedba e1f058a3"
  data-display-contents="true"
  style="position: relative; display: inline-block; margin-right: 8px"
>
  <div
    role="button"
    tabindex="0"
    class="_2b1a40c2 _352ce2b1 _94cc7cda e5c081a2 _78aa31a5 _1cbfc399 d906bc9a _48b8dee3 a93e87cd _88f38042"
    id="searchFilter_lang"
    aria-expanded="false"
    style="
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      padding: 6px 12px;
      border-radius: 16px;
      border: 1px solid rgba(0, 0, 0, 0.15);
      background: #fff;
      font-size: 14px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.9);
      height: 32px;
    "
  >
    <div
      class="dc91e787 _3677df2f _74bb146e _2af05753 _8fdf105d _6b2a2df0 _0c7584b0 _2af05753 e1f058a3"
      style="display: flex; align-items: center; gap: 4px"
    >
      <span>Language</span>
      <span
        id="langsCount"
        style="
          display: none;
          background: #0a66c2;
          color: #fff;
          border-radius: 50%;
          width: 18px;
          height: 18px;
          font-size: 11px;
          align-items: center;
          justify-content: center;
          margin-left: 4px;
        "
      ></span>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        id="caret-small"
        fill="currentColor"
        aria-hidden="true"
        width="16"
        height="16"
        viewBox="0 0 16 16"
        style="width: 16px; height: 16px; margin-left: 2px"
      >
        <path d="M8 11 3 6h10Z"></path>
      </svg>
    </div>
  </div>

  <div
    id="lang-dropdown-panel"
    style="
      display: none;
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      z-index: 1000;
      background: #fff;
      border: 1px solid rgba(0, 0, 0, 0.15);
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      width: 280px;
      padding: 12px;
    "
  >
    <div style="font-weight: 600; font-size: 14px; margin-bottom: 8px; color: rgba(0, 0, 0, 0.9)">
      Filter results by: Lang
    </div>
    <div
      style="
        max-height: 250px;
        overflow-y: auto;
        border: 1px solid rgba(0, 0, 0, 0.08);
        border-radius: 4px;
        padding: 4px;
        margin-bottom: 12px;
      "
    >
      <ul id="lang-options-container" style="list-style: none; padding: 0; margin: 0">
        <!-- Language options will be inserted here -->
      </ul>
    </div>
    <div style="display: flex; justify-content: flex-end; gap: 8px">
      <button
        id="lang_cancel"
        type="button"
        style="
          padding: 6px 12px;
          border: 1px solid rgba(0, 0, 0, 0.6);
          background: transparent;
          border-radius: 16px;
          cursor: pointer;
          font-weight: 600;
          font-size: 14px;
        "
      >
        Cancel
      </button>
      <button
        id="lang_show"
        type="button"
        style="
          padding: 6px 12px;
          border: none;
          background: #0a66c2;
          color: #fff;
          border-radius: 16px;
          cursor: pointer;
          font-weight: 600;
          font-size: 14px;
        "
      >
        Show results
      </button>
    </div>
  </div>
</div>`;
