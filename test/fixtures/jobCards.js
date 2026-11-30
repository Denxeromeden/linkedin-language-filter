export const jobCardHtml = ({
  jobId = "12345678",
  title = "Senior Software Engineer",
  extra = "",
  attrs = "",
} = {}) => `
<li data-occludable-job-id="${jobId}" ${attrs}>
  <div class="card-body">
    <span class="_4da622bc">${title}</span>
    ${extra}
  </div>
</li>`;

export const componentKeyCardHtml = ({ jobId = "23456789", title = "Product Designer" } = {}) => `
<li componentkey="job-card-component-ref-${jobId}">
  <div class="card-body">
    <span class="_4da622bc">${title}</span>
  </div>
</li>`;

export const resultsListHtml = (...cards) => `
<ul class="scaffold-layout__list">
  ${cards.join("")}
</ul>`;

export const filterBarHtml = () => `
<div id="JobsSearchFilters">
  <div role="radiogroup">
    <button type="button">Learn more</button>
  </div>
</div>`;

export const searchResultsPageHtml = (...cards) => `${filterBarHtml()}${resultsListHtml(...cards)}`;

export const renderFixture = (html) => {
  document.body.innerHTML = html;
};
