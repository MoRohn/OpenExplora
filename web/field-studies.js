export const fieldStudies = [
  {
    subject: 'Atmospheric science',
    title: 'Can we predict a rise in ozone?',
    art: 'haze',
    note: 'Beijing · 38 observations',
    question:
      'Can a six-hour ozone forecast beat the latest reading at Shunyi in Beijing? Find the largest miss relative to that baseline and test the predicted chance of a rise.',
    sources: [
      {
        kind: 'Table',
        label: 'Shunyi · Ozone (µg/m³)',
        locator:
          'Chen (2017) · UCI Beijing Multi-Site Air Quality · https://doi.org/10.24432/C5RK5G · CC BY 4.0 · six-hour samples from 1 March 2016, 00:00, indexed by elapsed hour',
        text: 'Hour,Ozone (µg/m³)\n0,3\n6,2\n12,47\n18,50\n24,3\n30,4\n36,59\n42,82\n48,6\n54,2\n60,49\n66,75\n72,10\n78,2\n84,4\n90,2\n96,43\n102,76\n108,73\n114,70\n120,36\n126,28\n132,30\n138,30\n144,3\n150,2\n156,75\n162,73\n168,71\n174,63\n180,71\n186,73\n192,51\n198,51\n204,73\n210,69\n216,69\n222,63',
      },
    ],
  },
  {
    subject: 'Signal discovery',
    title: 'Can we catch a drifting pulse?',
    art: 'array',
    note: 'Radio telescope · simulation',
    question:
      'A radio telescope scans for a pulse once a minute. With six minutes and eight readings per minute, can a moving sampling schedule detect more possible start times than a fixed one? Test faster drift too.',
    sources: [],
  },
  {
    subject: 'Human innovation',
    title: 'Can 3D printing meet fitting deadlines?',
    art: 'grip',
    note: 'Prosthetics · simulation',
    question:
      'Can a prosthetics lab reorder seven 3D print jobs to miss fewer fitting deadlines? Compare grouping by material with the best order and test the effect of changeover time.',
    sources: [
      {
        label: 'Prosthetic prototypes · simulation',
        locator: 'Illustrative print queue',
        kind: 'Table',
        text: 'Job,Material,Duration (min),Deadline (min)\nPalm,Nylon,46,210\nCuff,Flex,27,68\nJoint,Nylon,18,102\nGrip,Flex,35,165\nSocket,Nylon,52,255\nLiner,Flex,23,42\nThumb,Nylon,17,187',
      },
      {
        label: 'Printer assumptions',
        kind: 'Field note',
        locator: 'Simulation protocol',
        text: 'One printer. All times in minutes. A changeover takes 6 to 14 minutes. All jobs ready at time zero. Start with the initial material loaded. A late print misses its fitting slot.',
      },
    ],
  },
  {
    subject: 'Drinking water access',
    question:
      'How accurately could a planner forecast Ghana’s share of people with basic drinking water services? Compare annual errors against the previous year and check the largest miss.',
    sources: [
      {
        kind: 'Table',
        label: 'GHA · Population using basic drinking water services (%)',
        locator:
          'WHO and UNICEF JMP via World Bank WDI · https://data.worldbank.org/indicator/SH.H2O.BASW.ZS · CC BY 4.0 · 2006–2022 extract, 16 Dec 2026 release',
        text: 'Year,Population using basic drinking water services (%)\n2006,71.3651562013802\n2007,72.3892820833539\n2008,73.4152138090769\n2009,74.4422077321147\n2010,75.471267939183\n2011,76.5016404793149\n2012,77.5330954898138\n2013,78.565152693679\n2014,79.5978353673804\n2015,80.631160872114\n2016,81.6651456164371\n2017,82.6995725023601\n2018,83.7344677926836\n2019,84.7696150287459\n2020,85.8052795210658\n2021,86.841252750433\n2022,87.8775520835237',
      },
    ],
  },
  {
    subject: 'Food security',
    question:
      'Can we forecast Ethiopia’s cereal yield a year ahead? Find when a change in direction defeated the forecast and compare it with carrying the last harvest forward.',
    sources: [
      {
        kind: 'Table',
        label: 'ETH · Cereal yield (kg/ha)',
        locator:
          'FAO via World Bank WDI · https://data.worldbank.org/indicator/AG.YLD.CREL.KG · CC BY 4.0 · 2006–2022 extract, 16 Dec 2026 release',
        text: 'Year,Cereal yield (kg/ha)\n2006,1563.2\n2007,1448.5\n2008,1425.6\n2009,1650.2\n2010,1760.3\n2011,1764.2\n2012,1939.8\n2013,2066.1\n2014,2227.9\n2015,2337.1\n2016,2326.6\n2017,2518.7\n2018,2521.6\n2019,2711.2\n2020,2712.8\n2021,2660.6\n2022,2690.9',
      },
    ],
  },
  {
    subject: 'Digital inclusion',
    question:
      'Could the pace of internet adoption in Indonesia predict next year’s usage? Compare the forecast and the previous year during the 2016–2022 rollout.',
    sources: [
      {
        kind: 'Table',
        label: 'IDN · Individuals using the Internet (%)',
        locator:
          'ITU via World Bank WDI · https://data.worldbank.org/indicator/IT.NET.USER.ZS · CC BY 4.0 · 2006–2022 extract, 16 Dec 2026 release',
        text: 'Year,Individuals using the Internet (%)\n2006,4.7648131337\n2007,5.7862747293\n2008,7.917500019\n2009,6.92\n2010,10.92\n2011,12.28\n2012,14.52\n2013,14.94\n2014,17.1431598351\n2015,22.0627426034\n2016,25.4473537018\n2017,32.3358062507\n2018,39.9046386386\n2019,47.6906489788\n2020,53.72649449\n2021,62.10447842\n2022,66.48461277',
      },
    ],
  },
  {
    subject: 'Urban air quality',
    title: 'Can we predict a rise in ozone?',
    art: 'haze',
    note: 'Beijing · 38 observations',
    question:
      'Does a six-hour forecast of coarse and fine particles combined beat the latest PM10 reading at Tiantan? Which interval most challenges the method?',
    sources: [
      {
        kind: 'Table',
        label: 'Tiantan · PM10 (µg/m³)',
        locator:
          'Chen (2017) · UCI Beijing Multi-Site Air Quality · https://doi.org/10.24432/C5RK5G · CC BY 4.0 · six-hour samples from 1 March 2016, 00:00, indexed by elapsed hour',
        text: 'Hour,PM10 (µg/m³)\n0,81\n6,106\n12,100\n18,124\n24,200\n30,193\n36,227\n42,98\n48,149\n54,220\n60,307\n66,344\n72,369\n78,269\n84,324\n90,279\n96,781\n102,441\n108,299\n114,229\n120,124\n126,101\n132,163\n138,321\n144,236\n150,96\n156,42\n162,152\n168,29\n174,28\n180,18\n186,28\n192,12\n198,9\n204,12\n210,26\n216,36\n222,21',
      },
    ],
  },
  {
    subject: 'Weather prediction',
    title: 'Can we predict a rise in ozone?',
    art: 'haze',
    note: 'Beijing · 38 observations',
    question:
      'Can a model forecast temperature six hours ahead in Wanliu as the city warms and cools? Test both the value and the chance of a rise.',
    sources: [
      {
        kind: 'Table',
        label: 'Wanliu · Temperature (°C)',
        locator:
          'Chen (2017) · UCI Beijing Multi-Site Air Quality · https://doi.org/10.24432/C5RK5G · CC BY 4.0 · six-hour samples from 1 March 2016, 00:00, indexed by elapsed hour',
        text: 'Hour,Temperature (°C)\n0,-3.2\n6,-2.7\n12,6.9\n18,8.7\n24,2.2\n30,-2.5\n36,15\n42,14.2\n48,3.3\n54,4.2\n60,11.8\n66,11.6\n72,3.1\n78,1.3\n84,9\n90,8.4\n96,10.7\n102,7.4\n108,11.4\n114,10.7\n120,1\n126,0.4\n132,8.9\n138,9.2\n144,2.3\n150,4\n156,10.1\n162,7.1\n168,2.1\n174,-0.3\n180,4.3\n186,4.5\n192,0.3\n198,-2.4\n204,3.4\n210,3.8\n216,0.9\n222,-4.4',
      },
    ],
  },
  {
    subject: 'Open instrumentation',
    question:
      'Can we recover the formula for Signal from two optical channels and a dark reading? Predict the withheld calibration measurements and check for a simpler explanation.',
    sources: [
      {
        kind: 'Table',
        label: 'Optical bench · synthetic',
        locator: 'Calibration sequence',
        text: 'Sample,Left,Right,Dark,Signal\nA,11,5,2,14\nB,4,7,3,8\nC,21,4,1,24\nD,6,3,2,7\nE,8,9,5,12\nF,13,7,4,16\nG,10,8,6,12\nH,14,2,1,15',
      },
    ],
  },
]
