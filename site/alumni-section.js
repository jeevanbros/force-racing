(function () {
  const root = document.getElementById('fr-alumni-root');
  if (!root) return;

  const ALUMNI = [
    {
      photo: 'assets/images/alumni-1.jpg',
      name: 'Karthikeya Reddy',
      years: 'B.Tech 2020–2024',
      pastRole: 'Team Captain · Chassis Lead',
      work: 'Led 4130 Chromoly spaceframe design, torsional stiffness FEA, and vehicle integration.',
      profession: 'Vehicle Dynamics Engineer, Mahindra EV',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Ananya Sharma',
      years: 'B.Tech 2020–2024',
      pastRole: 'Aerodynamics Lead',
      work: 'Directed ANSYS CFD wing profiles, undertray diffuser, and carbon-fiber layup.',
      profession: 'CFD & Aero Analyst, Altair Engineering',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Siddharth Rao',
      years: 'B.Tech 2019–2023',
      pastRole: 'Powertrain Lead',
      work: 'Engineered intake restrictor plenum, exhaust tuning, and standalone ECU calibration.',
      profession: 'Powertrain Integration Engineer, Ather Energy',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Meghana Nair',
      years: 'B.Tech 2019–2023',
      pastRole: 'Electronics & DAQ Lead',
      work: 'Built CAN-bus telemetry, sensor harness, and pit-wall data acquisition.',
      profession: 'Embedded Firmware Engineer, Bosch Mobility',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Pranav Kulkarni',
      years: 'B.Tech 2018–2022',
      pastRole: 'Suspension & Steering Lead',
      work: 'Designed double-wishbone kinematics, wheel uprights, and damper setup.',
      profession: 'Chassis Design Engineer, Mercedes-Benz R&D',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Vikramaditya Joshi',
      years: 'B.Tech 2018–2022',
      pastRole: 'Brakes & Ergonomics Lead',
      work: 'Developed hydraulic braking circuit, pedal box, and driver cockpit packaging.',
      profession: 'Thermal & Brake Systems, Tata Technologies',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Harshitha Varma',
      years: 'B.Tech 2017–2021',
      pastRole: 'Team Manager · Driver',
      work: 'Managed SUPRA scrutineering, trackside testing, and endurance race strategy.',
      profession: 'Simulation & Track Operations, Motorsport',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    },
    {
      photo: 'assets/images/user-400.webp',
      name: 'Niharika Deshmukh',
      years: 'B.Tech 2017–2021',
      pastRole: 'Vice Captain · Cost & Design',
      work: 'Spearheaded FSAE Cost & Design reports, manufacturing BOM, and vendor tooling.',
      profession: 'M.Sc. Automotive Engineering, TU Delft',
      linkedin: 'https://www.linkedin.com/company/force-racing/'
    }
  ];

  const liIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/></svg>';

  root.innerHTML = `
    <div class="fr-alumni-grid">
      ${ALUMNI.map((a) => `
        <article class="fr-alumni-card">
          <div class="fr-alumni-photo-wrap">
            <img class="fr-alumni-photo" src="${a.photo}" alt="${a.name}" loading="lazy">
          </div>
          <div class="fr-alumni-content">
            <div class="fr-alumni-title">
              <h3>${a.name}</h3>
              <span class="fr-alumni-years">${a.years}</span>
            </div>
            <div class="fr-alumni-block">
              <span class="fr-alumni-label">Former Team Role</span>
              <p class="fr-alumni-role">${a.pastRole}</p>
              <p class="fr-alumni-work">${a.work}</p>
            </div>
            <div class="fr-alumni-block">
              <span class="fr-alumni-label">Current Profession</span>
              <p class="fr-alumni-prof">${a.profession}</p>
            </div>
            <div class="fr-alumni-foot">
              <a class="fr-li-icon-btn" href="${a.linkedin}" target="_blank" rel="noopener noreferrer" aria-label="${a.name} LinkedIn" title="LinkedIn">${liIcon}</a>
            </div>
          </div>
        </article>
      `).join('')}
    </div>
  `;
})();
