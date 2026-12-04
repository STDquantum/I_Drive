interface ISiteMetadataResult {
  siteTitle: string;
  siteUrl: string;
  description: string;
  logo: string;
  navLinks: {
    name: string;
    url: string;
  }[];
}

const data: ISiteMetadataResult = {
  siteTitle: '我的轨迹',
  siteUrl: 'https://stdquantum.github.io/I_Drive',
  logo: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQTtc69JxHNcmN1ETpMUX4dozAgAN6iPjWalQ&usqp=CAU',
  description: '记录我的轨迹',
  navLinks: [
    { name: '轨迹分析', url: '/route-studies' },
    { name: '活动统计', url: '/summary' },
  ],
};

export default data;
